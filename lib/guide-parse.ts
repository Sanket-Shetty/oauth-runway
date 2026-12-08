import { jsonrepair } from "jsonrepair";
import { Guide } from "./schema";

/**
 * Turn the model's text into a valid Guide, as forgivingly as is safe:
 *  1. extract the JSON (strip prose and code fences; keep a truncated tail for repair)
 *  2. JSON.parse, falling back to jsonrepair (unescaped quotes, missing commas, truncation…)
 *  3. normalize near-misses: enum casing and synonyms, strings vs arrays, numbers vs strings,
 *     missing fields; drop individual items that still cannot be made valid
 *  4. validate with zod, and require the minimum a guide needs to be useful.
 * Every fix is reported in `repairs`, so the UI can say what was patched.
 */

type Fix = string[];
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export function extractJson(text: string): string | null {
  const t = text.replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{");
  if (a < 0) return null;
  const b = t.lastIndexOf("}");
  // If the closing brace is missing (truncated output), hand the whole tail to jsonrepair.
  return b > a ? t.slice(a, b + 1) : t.slice(a);
}

function parseLoose(text: string, fixes: Fix): unknown | undefined {
  const json = extractJson(text);
  if (!json) return undefined;
  try {
    return JSON.parse(json);
  } catch {
    try {
      const repaired = jsonrepair(json);
      fixes.push("repaired malformed JSON syntax");
      return JSON.parse(repaired);
    } catch {
      // Last try: the whole text from the first brace (the slice may have cut a truncated tail badly).
      try {
        const tail = text.slice(text.indexOf("{"));
        const repaired = jsonrepair(tail);
        fixes.push("repaired truncated JSON");
        return JSON.parse(repaired);
      } catch {
        return undefined;
      }
    }
  }
}

// ---------- coercion helpers ----------

function str(v: unknown, fallback = ""): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map((x) => str(x)).filter(Boolean).join("; ");
  return fallback;
}
function nstr(v: unknown): string | null {
  const s = str(v).trim();
  return s && s.toLowerCase() !== "null" && s.toLowerCase() !== "n/a" ? s : null;
}
function bool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return /^(true|yes|y|1)$/i.test(v.trim());
  return Boolean(v);
}
function strArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => str(x)).filter((x) => x.trim() !== "");
  if (typeof v === "string" && v.trim()) return v.split(/\s*,\s*/).filter(Boolean);
  return [];
}
function arr(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (isObj(v)) return [v];
  return [];
}
function key(v: unknown) {
  return str(v).trim().toLowerCase().replace(/[\s-]+/g, "_");
}
function pick<T extends string>(v: unknown, allowed: readonly T[], synonyms: Record<string, T>, fallback: T, where: string, fixes: Fix): T {
  const k = key(v);
  if ((allowed as readonly string[]).includes(k)) return k as T;
  if (k in synonyms) return synonyms[k];
  const hit = allowed.find((a) => k.startsWith(a) || a.startsWith(k));
  if (k && hit) return hit;
  fixes.push(`${where}: "${str(v)}" → "${fallback}"`);
  return fallback;
}

const OWNERS = ["you", "agent", "provider", "you_with_agent"] as const;
const OWNER_SYN: Record<string, (typeof OWNERS)[number]> = {
  developer: "you", user: "you", human: "you", team: "you", admin: "you", you_and_agent: "you_with_agent", both: "you_with_agent",
  agent_and_you: "you_with_agent", "you+agent": "you_with_agent", "you_+_agent": "you_with_agent", ai: "agent", ai_agent: "agent",
  automated: "agent", wait: "provider", waiting: "provider", review: "provider", reviewer: "provider", platform: "provider", vendor: "provider",
};
const owner = (v: unknown, where: string, fixes: Fix) => pick(v, OWNERS, OWNER_SYN, "you", where, fixes);

function sourceIds(v: unknown): string[] {
  return strArr(v).map((s) => s.replace(/^\[|\]$/g, "").trim()).filter(Boolean);
}

function normStep(v: unknown, where: string, fixes: Fix) {
  if (typeof v === "string") return { text: v, owner: "you" as const, detail: null, url: null, sourceIds: [] };
  if (!isObj(v)) return null;
  const text = str(v.text ?? v.step ?? v.action ?? v.title).trim();
  if (!text) return null;
  return { text, owner: owner(v.owner, `${where}.owner`, fixes), detail: nstr(v.detail ?? v.details), url: nstr(v.url ?? v.link), sourceIds: sourceIds(v.sourceIds ?? v.sources) };
}

function normStage(v: unknown, i: number, fixes: Fix) {
  if (!isObj(v)) return null;
  const title = str(v.title ?? v.name).trim();
  const steps = arr(v.steps).map((s, j) => normStep(s, `stages[${i}].steps[${j}]`, fixes)).filter((s): s is NonNullable<typeof s> => s !== null);
  if (!title && steps.length === 0) return null;
  const o = owner(v.owner, `stages[${i}].owner`, fixes);
  return {
    title: title || `Stage ${i + 1}`,
    owner: o,
    duration: str(v.duration, "Varies") || "Varies",
    isWait: v.isWait === undefined ? o === "provider" : bool(v.isWait),
    summary: str(v.summary ?? v.description),
    steps,
    doneWhen: str(v.doneWhen ?? v.done_when, "Every step above is complete.") || "Every step above is complete.",
  };
}

/** Coerce a parsed object into the Guide shape. Never throws. */
export function normalizeGuide(raw: unknown, fallback: { name: string; website: string }, fixes: Fix): unknown {
  const r = isObj(raw) ? raw : {};
  const verdict = isObj(r.verdict) ? r.verdict : {};
  const composio = isObj(r.composio) ? r.composio : {};
  const access = isObj(r.access) ? r.access : {};
  const config = isObj(r.config) ? r.config : {};
  const handoff = isObj(r.handoff) ? r.handoff : {};
  const evidence = isObj(r.evidence) ? r.evidence : {};

  const dropped = (label: string, before: number, after: number) => { if (after < before) fixes.push(`dropped ${before - after} invalid ${label}`); };
  const keep = <T,>(items: unknown[], label: string, f: (x: unknown, i: number) => T | null): T[] => {
    const out = items.map(f).filter((x): x is T => x !== null);
    dropped(label, items.length, out.length);
    return out;
  };

  const sources = keep(arr(evidence.sources), "sources", (s, i) => {
    if (!isObj(s)) return null;
    const url = str(s.url).trim();
    if (!url) return null;
    return {
      id: str(s.id, `s${i + 1}`) || `s${i + 1}`,
      title: str(s.title, url) || url,
      url,
      kind: pick(s.kind, ["official_docs", "provider_policy", "composio_docs", "community", "probe"] as const,
        { official: "official_docs", docs: "official_docs", documentation: "official_docs", policy: "provider_policy", terms: "provider_policy", composio: "composio_docs", forum: "community", blog: "community", test: "probe" },
        "community", `sources[${i}].kind`, fixes),
      note: nstr(s.note),
    };
  });

  return {
    slug: str(r.slug),
    name: str(r.name, fallback.name) || fallback.name,
    website: str(r.website, fallback.website) || fallback.website,
    category: str(r.category, "Other") || "Other",
    generatedAt: str(r.generatedAt, new Date().toISOString()),
    origin: "live",
    summary: str(r.summary),
    verdict: {
      difficulty: pick(verdict.difficulty, ["easy", "moderate", "hard", "gated"] as const,
        { medium: "moderate", simple: "easy", low: "easy", high: "hard", difficult: "hard", very_hard: "hard", restricted: "gated", invite_only: "gated" },
        "moderate", "verdict.difficulty", fixes),
      headline: str(verdict.headline),
      firstConnection: str(verdict.firstConnection, "Unknown") || "Unknown",
      production: str(verdict.production, "Unknown") || "Unknown",
      handsOnEffort: str(verdict.handsOnEffort, "Unknown") || "Unknown",
      approval: pick(verdict.approval, ["none", "optional", "required_for_public", "required_always"] as const,
        { no: "none", not_required: "none", required: "required_for_public", public: "required_for_public", required_for_production: "required_for_public", always: "required_always" },
        "required_for_public", "verdict.approval", fixes),
      approvalDetail: str(verdict.approvalDetail),
      cost: nstr(verdict.cost),
    },
    access: {
      authType: pick(access.authType ?? access.auth_type, ["oauth2", "api_key", "basic", "no_api", "unknown"] as const,
        { oauth: "oauth2", "oauth 2.0": "oauth2", oauth2_0: "oauth2", oauth_2: "oauth2", apikey: "api_key", api_token: "api_key", token: "api_key", bearer: "api_key", bearer_token: "api_key",
          personal_access_token: "api_key", pat: "api_key", basic_auth: "basic", password: "basic", username_password: "basic", none: "no_api", no_public_api: "no_api", noapi: "no_api" },
        "unknown", "access.authType", fixes),
      mcpServer: nstr(access.mcpServer ?? access.mcp_server),
      plain: str(access.plain),
    },
    composio: {
      managedAuth: pick(composio.managedAuth, ["available", "not_available", "unknown"] as const,
        { yes: "available", true: "available", no: "not_available", false: "not_available", unavailable: "not_available" }, "unknown", "composio.managedAuth", fixes),
      note: str(composio.note),
      toolkit: pick(composio.toolkit, ["listed", "not_listed", "unknown"] as const,
        { yes: "listed", true: "listed", available: "listed", no: "not_listed", false: "not_listed", missing: "not_listed" }, "unknown", "composio.toolkit", fixes),
      toolkitUrl: nstr(composio.toolkitUrl),
      route: pick(composio.route, ["managed_oauth", "own_oauth_app", "user_api_key", "custom_toolkit", "no_api_workaround", "unknown"] as const,
        { managed: "managed_oauth", managed_auth: "managed_oauth", own_app: "own_oauth_app", byo: "own_oauth_app", bring_your_own_app: "own_oauth_app", custom_oauth_app: "own_oauth_app",
          api_key: "user_api_key", apikey: "user_api_key", custom: "custom_toolkit", custom_tools: "custom_toolkit", mcp: "custom_toolkit", custom_mcp: "custom_toolkit",
          no_api: "no_api_workaround", workaround: "no_api_workaround", none: "no_api_workaround" },
        "unknown", "composio.route", fixes),
    },
    config: {
      consoleUrl: nstr(config.consoleUrl), docsUrl: nstr(config.docsUrl), authorizeUrl: nstr(config.authorizeUrl), tokenUrl: nstr(config.tokenUrl),
      pkce: pick(config.pkce, ["required", "supported", "not_supported", "not_applicable", "unknown"] as const,
        { yes: "supported", true: "supported", optional: "supported", s256: "supported", no: "not_supported", false: "not_supported", unsupported: "not_supported",
          na: "not_applicable", "n/a": "not_applicable", none: "not_applicable", not_relevant: "not_applicable" }, "unknown", "config.pkce", fixes),
      refreshTokens: str(config.refreshTokens, "Not documented") || "Not documented",
      redirectUri: str(config.redirectUri, "Not documented") || "Not documented",
    },
    stages: keep(arr(r.stages), "stages", (s, i) => normStage(s, i, fixes)),
    requirements: keep(arr(r.requirements), "requirements", (q, i) => {
      if (typeof q === "string") return { item: q, neededFor: "both" as const, detail: "", sourceIds: [] };
      if (!isObj(q) || !str(q.item ?? q.title).trim()) return null;
      return {
        item: str(q.item ?? q.title),
        neededFor: pick(q.neededFor, ["development", "production", "both"] as const, { dev: "development", prod: "production", all: "both" }, "both", `requirements[${i}].neededFor`, fixes),
        detail: str(q.detail), sourceIds: sourceIds(q.sourceIds),
      };
    }),
    scopes: keep(arr(r.scopes), "scopes", (s, i) => {
      if (!isObj(s) || !str(s.scope ?? s.name).trim()) return null;
      return {
        scope: str(s.scope ?? s.name), purpose: str(s.purpose),
        tier: pick(s.tier, ["basic", "sensitive", "restricted", "gated", "unknown"] as const, { standard: "basic", public: "basic", non_sensitive: "basic", default: "basic", elevated: "sensitive", partner: "gated" }, "unknown", `scopes[${i}].tier`, fixes),
        triggersReview: bool(s.triggersReview), note: nstr(s.note),
      };
    }),
    blockers: keep(arr(r.blockers), "blockers", (b, i) => {
      if (!isObj(b) || !str(b.title).trim()) return null;
      return {
        title: str(b.title),
        likelihood: pick(b.likelihood, ["common", "occasional", "rare"] as const, { high: "common", likely: "common", frequent: "common", medium: "occasional", sometimes: "occasional", low: "rare", unlikely: "rare" }, "occasional", `blockers[${i}].likelihood`, fixes),
        symptom: str(b.symptom), whatToDo: str(b.whatToDo ?? b.fix), sourceIds: sourceIds(b.sourceIds),
      };
    }),
    nuances: keep(arr(r.nuances), "nuances", (n) => {
      if (typeof n === "string") return n.trim() ? { text: n, sourceIds: [] } : null;
      if (!isObj(n) || !str(n.text).trim()) return null;
      return { text: str(n.text), sourceIds: sourceIds(n.sourceIds) };
    }),
    handoff: { agentCanDo: strArr(handoff.agentCanDo), youMustDo: strArr(handoff.youMustDo) },
    drafts: keep(arr(r.drafts), "drafts", (d) => {
      if (!isObj(d) || !str(d.content).trim()) return null;
      return { title: str(d.title, "Draft") || "Draft", usedWhere: str(d.usedWhere), content: str(d.content) };
    }),
    evidence: {
      confidence: pick(evidence.confidence, ["high", "medium", "low"] as const, { moderate: "medium" }, "medium", "evidence.confidence", fixes),
      sources,
      tests: [], // filled from probes that really ran
      verification: keep(arr(evidence.verification), "verification items", (v, i) => {
        if (!isObj(v) || !str(v.claim).trim()) return null;
        return {
          claim: str(v.claim),
          status: pick(v.status, ["confirmed", "corrected", "unverified", "contradicted"] as const, { verified: "confirmed", true: "confirmed", disputed: "contradicted", false: "contradicted", unknown: "unverified", unconfirmed: "unverified" }, "unverified", `verification[${i}].status`, fixes),
          note: str(v.note), sourceIds: sourceIds(v.sourceIds),
        };
      }),
      uncertainties: strArr(evidence.uncertainties),
    },
  };
}

export type ParseResult = { ok: true; guide: Guide; repairs: string[] } | { ok: false; issues: string; repairs: string[] };

export function parseGuide(text: string, fallback: { name: string; website: string }): ParseResult {
  const fixes: Fix = [];
  const raw = parseLoose(text, fixes);
  if (raw === undefined) return { ok: false, issues: "No parseable JSON object found in the output.", repairs: fixes };
  const normalized = normalizeGuide(raw, fallback, fixes);
  const r = Guide.safeParse(normalized);
  if (!r.success) {
    return { ok: false, issues: r.error.issues.slice(0, 25).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"), repairs: fixes };
  }
  const g = r.data;
  // Minimum content for a guide to be worth showing.
  const missing: string[] = [];
  if (g.stages.length === 0 || g.stages.every((s) => s.steps.length === 0)) missing.push("stages: at least one stage with steps is required");
  if (!g.verdict.headline.trim()) missing.push("verdict.headline: required");
  if (!g.summary.trim()) missing.push("summary: required");
  if (missing.length) return { ok: false, issues: missing.join("\n"), repairs: fixes };
  return { ok: true, guide: g, repairs: fixes };
}
