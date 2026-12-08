/**
 * Live guide generation.
 *
 * Phase 1 — investigate: Claude searches and reads the provider's docs, and
 *   calls our probe tools to hit the real authorize endpoint, discovery
 *   document and developer console. Every action is streamed to the UI.
 * Phase 2 — write: Claude turns its notes into a Guide (JSON validated against the zod schema, one repair pass).
 * Phase 3 — check: code, not the model, fills `evidence.tests` with the probes
 *   that really ran, and downgrades any "confirmed" claim whose sources the
 *   agent never opened.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { Guide } from "./schema";
import { parseGuide } from "./guide-parse";
import { saveFailedDraft } from "./store";

const GUIDE_SCHEMA_TEXT = JSON.stringify(z.toJSONSchema(Guide));
import { probeAuthorize, probeDiscovery, probePage, type ProbeResult } from "./probes";
import { composioManagedStatus, slugify } from "./catalog";
import { anthropicClient } from "./anthropic";

export type AgentEvent =
  | { type: "phase"; phase: "investigate" | "write" | "check" | "done"; message: string }
  | { type: "search"; query: string }
  | { type: "results"; count: number; top: { title: string; url: string }[] }
  | { type: "fetch"; url: string; title?: string; ok: boolean }
  | { type: "probe"; name: string; status: ProbeResult["status"]; result: string; method: string }
  | { type: "note"; text: string }
  | { type: "guide"; guide: Guide }
  | { type: "cost"; usd: number; summary: string }
  | { type: "error"; message: string };

const MODEL = process.env.OAUTH_RUNWAY_MODEL || "claude-opus-5-5";
const IS_HAIKU = /haiku/.test(MODEL);
type Effort = "low" | "medium" | "high";
const EFFORT = (["low", "medium", "high"].includes(process.env.OAUTH_RUNWAY_EFFORT || "") ? process.env.OAUTH_RUNWAY_EFFORT : "medium") as Effort;
// Haiku 5.5 has no server-side refusal fallback (the param returns 400) and uses the basic web tool versions.
const MODEL_OPTS = IS_HAIKU ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
const SEARCHES = Number(process.env.OAUTH_RUNWAY_MAX_SEARCHES || (IS_HAIKU ? 4 : 6));
const FETCHES = Number(process.env.OAUTH_RUNWAY_MAX_FETCHES || (IS_HAIKU ? 4 : 8));
const FETCH_TOKENS = IS_HAIKU ? 12000 : 30000;
const WEB_TOOLS = IS_HAIKU
  ? [
      { type: "web_search_20250305" as const, name: "web_search" as const, max_uses: SEARCHES },
      { type: "web_fetch_20250910" as const, name: "web_fetch" as const, max_uses: FETCHES, max_content_tokens: FETCH_TOKENS },
    ]
  : [
      { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: SEARCHES },
      { type: "web_fetch_20260209" as const, name: "web_fetch" as const, max_uses: FETCHES, max_content_tokens: FETCH_TOKENS },
    ];
// $ per million tokens (input, output) and per search; used for a live cost meter and a hard per-run cap.
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5], "claude-sonnet-5-5": [2, 10], "claude-opus-5-5": [4, 20],
};
const SEARCH_COST = 0.01;
const MAX_RUN_USD = Number(process.env.OAUTH_RUNWAY_MAX_RUN_USD || 0.5);

type UsageLike = {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

class Meter {
  inTok = 0; outTok = 0; searches = 0;
  add(u: UsageLike | undefined) {
    if (!u) return;
    this.inTok += (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    this.outTok += u.output_tokens ?? 0;
    this.searches += u.server_tool_use?.web_search_requests ?? 0;
  }
  usd() {
    const [pi, po] = PRICES[MODEL] ?? [4, 20];
    // Haiku 5.5 bills prompts over 100K tokens at 5x; FETCH_TOKENS keeps requests under that.
    return (this.inTok * pi + this.outTok * po) / 1e6 + this.searches * SEARCH_COST;
  }
  summary() {
    return `${MODEL} · ${this.inTok.toLocaleString()} in / ${this.outTok.toLocaleString()} out tokens · ${this.searches} searches · ≈ $${this.usd().toFixed(3)}`;
  }
}

const INVESTIGATE_SYSTEM = `You are an OAuth setup investigator working for a developer who is building an AI agent product.
Their users will connect a third-party app via OAuth. Before launch the developer may need to register a provider OAuth app
(client id/secret), configure redirect URIs and scopes, and pass provider review, verification or partner approval.

Your job: investigate ONE app quickly and precisely, then write research notes another writer will turn into a guide.

Find, preferring the provider's own current docs and policy pages:
1. Where and how to register an OAuth app (console URL, account type needed, any company/business verification).
2. Authorize and token endpoints, PKCE support, redirect URI rules, token lifetimes and refresh behaviour.
3. Scopes an AI agent would typically need, and which of them trigger review, verification, or partner approval.
4. Any review / verification / marketplace / partner program: when it is required (dev vs production vs public listing),
   what it asks for (privacy policy, demo video, security assessment, business docs), how long it takes, cost.
5. Paid tiers or plans required to use the API at all.
6. Common blockers and exact error messages, and what to do about them.

Use the probe tools — they make real HTTP requests:
- probe_authorize_endpoint on the authorize URL you found (fake client id; tells us if the endpoint is real).
- probe_discovery on the auth server origin(s).
- probe_page on the developer console URL (tells us if it requires login) and on the main OAuth doc.

Rules:
- Be efficient: a handful of targeted searches, open the 3-6 most authoritative pages. Do not wander.
- Distinguish facts from official docs vs community reports (forums, blogs) vs your inference. Never guess silently.
- If the app does not support OAuth (API keys only, or no public API), say so clearly — that is a valid finding.
- Final message: research notes in Markdown with sections: Identity (official name, website, category), Endpoints,
  Registration, Scopes, Review & approval (with wait times + whether official or community), Costs, Blockers,
  Uncertainties, Sources (URL + one line on what each supports; mark [opened] for pages you fetched).`;

const WRITE_SYSTEM = `You turn OAuth research notes into a developer guide (JSON matching the provided schema).
The reader is a developer building an AI agent who must decide how much work and waiting stands between them and
"any user can connect this app in production", and what to do next.

Guidance:
- summary/verdict: honest bottom line. Separate firstConnection (developer's own test account works), production
  (arbitrary external users can connect, including review wait), handsOnEffort (active work only), and cost. Use ranges.
  If wait times come from community reports, say so in approvalDetail.
  firstConnection / production / handsOnEffort / cost are displayed in small table cells: keep each to a few words
  (e.g. "20-45 min", "2-6 weeks (app review)", "4-8 hours", "$200/mo API tier"). Put the explanation in approvalDetail.
- difficulty: easy = self-serve, no review; moderate = review for public use or notable config; hard = formal
  verification / security assessment / weeks of waiting; gated = provider must grant access, paid tier or partner
  program before you can even build.
- stages: ordered phases from account creation to production; waiting phases have isWait=true and owner "provider".
  Step owner: "agent" if an AI agent can do it without the developer's login (research, drafting, verifying endpoints),
  "you" if it needs their login, legal acceptance, payment, identity/business verification, or a submit click,
  "you_with_agent" if the agent prepares values and the developer pastes/clicks. Include exact field names/values.
- drafts: 2-3 ready-to-paste texts they will need (app description, scope justification, reviewer notes or an email
  to the provider). Use {{YourProduct}}-style placeholders.
- evidence.sources: only URLs present in the notes. id s1, s2... Reference them via sourceIds. kind "probe" is not
  used for web pages. evidence.tests: return an empty array (the system fills it with probes that actually ran).
- evidence.verification: 4-6 decision-relevant claims; status "confirmed" only when an [opened] official source
  supports it, "unverified" when only search snippets or community sources support it, "contradicted" when sources
  disagree. evidence.uncertainties: what remains unknown.
- If the notes show the app has no OAuth, still return a guide: difficulty "gated", explain the alternative
  (API key / no API), and keep stages minimal.
- Keep it tight and concrete. No marketing language.`;

const probeTools: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "probe_authorize_endpoint",
    description: "Make a real GET request to an OAuth authorize URL with a fake client_id and report how the server responds. Use to confirm the documented endpoint is live.",
    input_schema: {
      type: "object",
      properties: {
        authorize_url: { type: "string", description: "Full https authorize endpoint URL without query string" },
        scope: { type: "string", description: "Optional scope string to include" },
      },
      required: ["authorize_url"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "probe_discovery",
    description: "Look for OAuth 2.0 / OpenID Connect discovery metadata (/.well-known/openid-configuration and /.well-known/oauth-authorization-server) on the given https origins.",
    input_schema: {
      type: "object",
      properties: { origins: { type: "array", items: { type: "string" }, description: "e.g. ['https://login.example.com']" } },
      required: ["origins"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "probe_page",
    description: "Fetch a page anonymously and report HTTP status, redirects, and whether it requires sign-in. Use for the developer console and key docs.",
    input_schema: {
      type: "object",
      properties: { url: { type: "string" }, label: { type: "string", description: "e.g. 'Developer console'" } },
      required: ["url", "label"],
      additionalProperties: false,
    },
    strict: true,
  },
];

function safeUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const x = new URL(u);
    if (x.protocol !== "https:") return null;
    // keep probes off private networks
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/.test(x.hostname) || !x.hostname.includes(".")) return null;
    return x.toString();
  } catch {
    return null;
  }
}

async function runProbe(name: string, input: Record<string, unknown>): Promise<ProbeResult | string> {
  if (name === "probe_authorize_endpoint") {
    const u = safeUrl(input.authorize_url);
    if (!u) return "Rejected: authorize_url must be a public https URL";
    return probeAuthorize(u, typeof input.scope === "string" ? input.scope : undefined);
  }
  if (name === "probe_discovery") {
    const origins = (Array.isArray(input.origins) ? input.origins : []).map(safeUrl).filter(Boolean).slice(0, 3) as string[];
    if (!origins.length) return "Rejected: provide public https origins";
    return probeDiscovery(origins.map((o) => new URL(o).origin));
  }
  if (name === "probe_page") {
    const u = safeUrl(input.url);
    if (!u) return "Rejected: url must be a public https URL";
    return probePage(u, String(input.label || "Page").slice(0, 40));
  }
  return `Unknown tool ${name}`;
}

const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();

export async function generateGuide(query: string, emit: (e: AgentEvent) => void, signal?: AbortSignal): Promise<Guide> {
  const client = anthropicClient();
  const probes: ProbeResult[] = [];
  const meter = new Meter();
  const opened = new Map<string, string>(); // norm url -> title
  const searched = new Map<string, string>();

  // ---------- Phase 1: investigate ----------
  emit({ type: "phase", phase: "investigate", message: `Investigating “${query}”` });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content: `App to investigate: ${query}\nToday's date: ${new Date().toISOString().slice(0, 10)}.\nIdentify the app, then investigate its OAuth app setup and approval path.`,
    },
  ];
  let notes = "";
  for (let turn = 0; turn < 10; turn++) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 16000,
        ...MODEL_OPTS,
        system: INVESTIGATE_SYSTEM,
        output_config: { effort: EFFORT },
        tools: [...WEB_TOOLS, ...probeTools],
        messages,
      },
      { signal },
    );
    stream.on("contentBlock", (block) => {
      const b = block as unknown as Record<string, any>;
      if (b.type === "server_tool_use" && b.name === "web_search") emit({ type: "search", query: String(b.input?.query ?? "") });
      else if (b.type === "server_tool_use" && b.name === "web_fetch") emit({ type: "fetch", url: String(b.input?.url ?? ""), ok: true });
      else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
        const top = b.content.filter((r: any) => r.url).map((r: any) => ({ title: r.title, url: r.url }));
        top.forEach((r: { title: string; url: string }) => searched.set(norm(r.url), r.title));
        emit({ type: "results", count: top.length, top: top.slice(0, 4) });
      } else if (b.type === "web_fetch_tool_result") {
        const c = b.content;
        if (c?.type === "web_fetch_result" && c.url) opened.set(norm(c.url), c.content?.title || c.url);
        else emit({ type: "note", text: `A page could not be fetched (${c?.error_code ?? "error"}).` });
      } else if (b.type === "text" && b.text?.trim()) {
        const t = b.text.trim();
        // Skip citation fragments (".", short clauses); show only substantive notes.
        if (t.length >= 60 && t.length < 600 && /^[A-Z#*-]/.test(t)) emit({ type: "note", text: t });
      }
    });
    const msg = await stream.finalMessage();
    meter.add(msg.usage);
    emit({ type: "cost", usd: meter.usd(), summary: meter.summary() });
    if (meter.usd() > MAX_RUN_USD * 0.7) {
      // Stop investigating early and write the guide from what was found, to stay under the cap.
      const partial = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n\n");
      emit({ type: "note", text: "Budget guard: stopping research early and writing the guide from what was found." });
      notes = (partial ? partial + "\n\n" : "") + "(Research stopped early by the budget guard; findings may be incomplete.)";
      break;
    }
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });

    if (msg.stop_reason === "refusal") throw new Error("The model declined this request.");
    if (msg.stop_reason === "pause_turn") continue;

    const toolUses = msg.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
    if (msg.stop_reason === "tool_use" && toolUses.length) {
      const results = await Promise.all(
        toolUses.map(async (tu) => {
          const r = await runProbe(tu.name, (tu.input ?? {}) as Record<string, unknown>);
          if (typeof r !== "string") {
            probes.push(r);
            emit({ type: "probe", name: r.name, status: r.status, result: r.result, method: r.method });
          }
          return {
            type: "tool_result" as const,
            tool_use_id: tu.id,
            content: typeof r === "string" ? r : JSON.stringify(r),
            is_error: typeof r === "string",
          };
        }),
      );
      messages.push({ role: "user", content: results });
      continue;
    }
    notes = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n\n");
    break;
  }
  if (!notes.trim() && meter.usd() <= MAX_RUN_USD * 0.7) {
    // The loop ran out of turns mid-research: ask for the notes with tools switched off.
    emit({ type: "note", text: "Wrapping up research and writing notes from what was found." });
    try {
      const wrap = await client.beta.messages
        .stream(
          {
            model: MODEL, max_tokens: 8000, ...MODEL_OPTS, system: INVESTIGATE_SYSTEM, output_config: { effort: EFFORT },
            tools: [...WEB_TOOLS, ...probeTools], tool_choice: { type: "none" },
            messages: [...messages, { role: "user", content: "Stop researching now. Write your final research notes from everything gathered so far, marking anything unconfirmed." }],
          },
          { signal },
        )
        .finalMessage();
      meter.add(wrap.usage);
      emit({ type: "cost", usd: meter.usd(), summary: meter.summary() });
      notes = wrap.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n\n");
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  }
  if (!notes.trim()) {
    if (opened.size === 0 && probes.length === 0) throw new Error("The agent could not find information about this app. Check the spelling, or enter its website (e.g. airtable.com).");
    notes = "(The investigation produced no written notes. Base the guide only on the opened pages and probe results listed above; set confidence to low and list what is unknown.)";
  }

  // ---------- Phase 2: write ----------
  emit({ type: "phase", phase: "write", message: "Writing the guide from the evidence" });
  const openedList = [...opened.entries()].map(([u, t]) => `- [opened] https://${u} — ${t}`).join("\n") || "- (none)";
  const probeList = probes.map((p) => `- [${p.status}] ${p.name}: ${p.method} → ${p.result}`).join("\n") || "- (no probes ran)";
  const managedGuess = composioManagedStatus(query);
  // The Guide schema is too large for constrained decoding ("compiled grammar is too large"),
  // so the model writes JSON against the schema text and we validate it ourselves,
  // with one repair pass on failure.
  const context = `Today's date: ${new Date().toISOString().slice(0, 10)}. origin must be "live".
Composio managed auth lookup for "${query}": ${managedGuess} (from Composio's managed OAuth directory; "unknown" means not in the managed list — likely bring-your-own-app, but say so cautiously). Composio context: with managed auth Composio supplies a shared OAuth app; developers bring their own app for their own brand on the consent screen, dedicated rate limits, extra scopes, faster polling triggers, or custom instances; with their own app they create an auth config in the Composio dashboard and register the redirect URI shown there.

Pages the agent actually opened:
${openedList}

Probes that actually ran:
${probeList}

Research notes:
${notes}`;
  const system = `${WRITE_SYSTEM}

Output format: return ONLY one JSON object, with no prose and no code fences, that validates against this JSON Schema.
Every property is required; use null or [] where nothing applies.
JSON rules: escape every double quote inside a string value as \\" (or use single quotes in prose instead), escape newlines inside strings as \\n, no trailing commas, no comments. Use the exact lowercase enum values from the schema.
${GUIDE_SCHEMA_TEXT}`;

  async function ask(msgs: Anthropic.Beta.Messages.BetaMessageParam[]) {
    const res = await client.beta.messages
      .stream({ model: MODEL, max_tokens: 32000, ...MODEL_OPTS, system, output_config: { effort: EFFORT }, messages: msgs }, { signal })
      .finalMessage();
    meter.add(res.usage);
    emit({ type: "cost", usd: meter.usd(), summary: meter.summary() });
    if (res.stop_reason === "refusal") throw new Error("The model declined to write this guide.");
    // A guide cut off by max_tokens is still worth parsing: jsonrepair closes the open structures.
    if (res.stop_reason === "max_tokens") emit({ type: "note", text: "The draft hit the length limit; repairing the truncated JSON." });
    return res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  }
  const fallback = { name: query.replace(/^https?:\/\//, "").replace(/\/.*$/, ""), website: query };
  const report = (repairs: string[]) => {
    if (repairs.length) emit({ type: "note", text: `Auto-fixed the draft: ${repairs.slice(0, 4).join("; ")}${repairs.length > 4 ? ` (+${repairs.length - 4} more)` : ""}.` });
  };

  const first = await ask([{ role: "user", content: context }]);
  let result = parseGuide(first, fallback);
  if (!result.ok) {
    emit({ type: "note", text: "First draft could not be used as is; asking the model to fix it." });
    const repaired = await ask([
      { role: "user", content: context },
      { role: "assistant", content: first },
      { role: "user", content: `That output cannot be used. Problems:\n${result.issues}\nReturn the complete corrected guide as one valid JSON object only. Escape double quotes inside strings.` },
    ]);
    const second = parseGuide(repaired, fallback);
    if (!second.ok) {
      await saveFailedDraft(query, [first, repaired]);
      throw new Error("The agent could not produce a usable guide for this app. Try again, or try the app's website instead of its name.");
    }
    result = second;
  }
  report(result.repairs);
  const g = result.guide;

  // ---------- Phase 3: check (deterministic) ----------
  emit({ type: "phase", phase: "check", message: "Checking claims against what was actually opened and tested" });
  g.origin = "live";
  g.generatedAt = new Date().toISOString();
  g.slug = slugify(g.name || query) || slugify(query);
  if (managedGuess === "available") g.composio.managedAuth = "available";
  g.evidence.tests = probes; // only what really ran
  const byId = new Map(g.evidence.sources.map((s) => [s.id, s]));
  // URLs hit by a live probe count as checked too (the probe saw the real response).
  const probed = new Set(probes.flatMap((p) => [...p.method.matchAll(/GET (\S+)/g)].map((m) => norm(m[1]))));
  const checked = (url: string) => opened.has(norm(url)) || probed.has(norm(url));
  let downgraded = 0;
  for (const v of g.evidence.verification) {
    if (v.status !== "confirmed") continue;
    const wasOpened = v.sourceIds.some((id) => {
      const s = byId.get(id);
      return s && checked(s.url);
    });
    if (!wasOpened) {
      v.status = "unverified";
      v.note += " (Downgraded automatically: the agent cited this source but did not open it during the run.)";
      downgraded++;
    }
  }
  for (const s of g.evidence.sources) {
    const seen = opened.has(norm(s.url)) ? "opened by agent" : probed.has(norm(s.url)) ? "probed live by agent" : searched.has(norm(s.url)) ? "seen in search results only" : "cited from notes, not opened";
    s.note = s.note ? `${s.note} · ${seen}` : seen;
  }
  if (downgraded) emit({ type: "note", text: `Downgraded ${downgraded} claim(s) to “unverified” because their sources were never opened.` });
  g.evidence.uncertainties.push(`Generated live by ${MODEL} at ${EFFORT} effort in one pass (${meter.searches} searches, ${opened.size} pages opened, ${probes.length} probes). Not independently audited.`);
  emit({ type: "phase", phase: "done", message: `Guide ready · ${meter.summary()}` });
  return g;
}
