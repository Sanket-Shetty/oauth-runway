/**
 * Is an app on Composio, and how does it connect?
 *
 * Composio publishes one Markdown page per toolkit at docs.composio.dev/toolkits/<slug>.md.
 * A 200 means Composio has a ready-made toolkit; the page header lists the auth methods
 * ("**Auth:** OAUTH2, API_KEY") and whether Composio-managed OAuth is available.
 * A 404 for every likely slug means Composio has no toolkit under those names.
 *
 * This runs in code (no model tokens), and its answer overrides whatever the model writes.
 */

import type { ProbeResult } from "./probes";

export type ToolkitLookup = {
  status: "listed" | "not_listed" | "unknown";
  slug: string | null;
  url: string | null;
  name: string | null;
  auth: string[]; // e.g. ["OAUTH2", "API_KEY"]
  managedOAuth: boolean | null;
  tools: number | null;
  /** false when only one word of the name matched (e.g. "Fathom" for "Fathom Analytics"): it may be another app. */
  exact: boolean;
  /** Composio's one-line description of the toolkit, to tell same-name apps apart. */
  description: string | null;
  tried: string[];
  probe: ProbeResult;
};

const BASE = "https://docs.composio.dev/toolkits/";
const UA = "oauth-runway-probe/1.0 (+https://github.com/Sanket-Shetty/oauth-runway)";

/** Likely Composio slugs for an app name or website ("Google Sheets" → googlesheets, google_sheets). */
export function toolkitSlugCandidates(...names: (string | null | undefined)[]): string[] {
  const { full, single } = slugPlan(...names);
  return [...full, ...single];
}

/** Full-name slugs (trusted) and single-word slugs (possible matches only). */
export function slugPlan(...names: (string | null | undefined)[]): { full: string[]; single: string[] } {
  const out = new Set<string>();
  // "X (Twitter)" → also try "Twitter"; "Microsoft Outlook (Microsoft Graph)" → also "Microsoft Graph".
  const expanded = names.flatMap((n) => (n ? [n, ...[...n.matchAll(/\(([^)]+)\)/g)].map((m) => m[1])] : []));
  const singles = new Set<string>();
  for (const raw of expanded) {
    if (!raw) continue;
    const base = raw
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/.*$/, "")
      .replace(/\(.*?\)/g, "")
      .replace(/\.(com|io|app|so|co|ai|dev|net|org|me|hq)$/g, "")
      .trim();
    if (!base) continue;
    const words = base.split(/[^a-z0-9]+/).filter(Boolean);
    if (!words.length) continue;
    out.add(words.join(""));
    out.add(words.join("_"));
    if (words.length > 1) words.forEach((w) => singles.add(w));
  }
  // Single words last ("outlook" from "Microsoft Outlook"), skipping generic ones.
  const generic = new Set(["microsoft", "google", "the", "app", "api", "for", "and", "workspace", "graph", "cloud", "online", "analytics"]);
  const ok = (s: string) => /^[a-z0-9_]{2,40}$/.test(s);
  const full = [...out].filter(ok).slice(0, 5);
  const single = [...singles].filter((w) => !generic.has(w) && w.length >= 5 && !full.includes(w) && ok(w)).slice(0, 3);
  return { full, single };
}

function parsePage(md: string) {
  const field = (label: string) => md.match(new RegExp(`\\*\\*${label}:?\\*\\*:?\\s*([^\\n]+)`, "i"))?.[1]?.trim() ?? null;
  const auth = (field("Auth") ?? "").split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9_]+$/.test(s));
  const managed = field("Composio-managed OAuth available\\?");
  const tools = Number(field("Tools"));
  const name = md.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? null;
  const description = md.match(/^#\s+.+\n+([^\n#*-][^\n]{10,400})/m)?.[1]?.trim() ?? null;
  return {
    description,
    auth,
    managedOAuth: managed ? /^yes/i.test(managed) : null,
    tools: Number.isFinite(tools) && tools > 0 ? tools : null,
    name,
  };
}

async function get(url: string, ms = 9000): Promise<{ status: number; text: string } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": UA, accept: "text/markdown,text/plain,*/*" } });
    return { status: res.status, text: res.status === 200 ? await res.text() : "" };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function lookupToolkit(...names: (string | null | undefined)[]): Promise<ToolkitLookup> {
  const { full, single } = slugPlan(...names);
  const tried = [...full, ...single];
  const date = new Date().toISOString().slice(0, 10);
  let anyAnswer = false;
  for (const slug of tried) {
    const exact = full.includes(slug);
    const url = `${BASE}${slug}.md`;
    const r = await get(url);
    if (!r) continue;
    anyAnswer = true;
    if (r.status === 200 && /\*\*Slug:?\*\*/i.test(r.text)) {
      const p = parsePage(r.text);
      const authText = p.auth.length ? p.auth.join(", ") : "not stated";
      return {
        status: "listed", slug, url: `${BASE}${slug}`, name: p.name, auth: p.auth, managedOAuth: p.managedOAuth, tools: p.tools, exact, description: p.description, tried,
        probe: {
          name: "Composio toolkit lookup",
          method: `GET ${url}`,
          result: `HTTP 200: Composio has a "${p.name ?? slug}" toolkit${p.tools ? ` with ${p.tools} tools` : ""}. Auth: ${authText}. Composio-managed OAuth: ${p.managedOAuth === null ? "not stated" : p.managedOAuth ? "yes" : "no"}.${exact ? "" : " Matched on one word of the name only, so it may be a different app."}`,
          status: exact ? "pass" : "inconclusive",
          date,
        },
      };
    }
  }
  const status = anyAnswer ? "not_listed" : "unknown";
  return {
    status, slug: null, url: null, name: null, auth: [], managedOAuth: null, tools: null, exact: true, description: null, tried,
    probe: {
      name: "Composio toolkit lookup",
      method: `GET ${BASE}{${tried.join(",")}}.md`,
      result: status === "not_listed"
        ? `No Composio toolkit page under ${tried.map((s) => `"${s}"`).join(", ") || "any guessed name"}. Composio may not support this app yet (or uses a different name).`
        : "Could not reach Composio's toolkit directory.",
      status: status === "not_listed" ? "fail" : "inconclusive",
      date,
    },
  };
}

export type AuthTypeValue = "oauth2" | "api_key" | "basic" | "no_api" | "unknown";
export type RouteValue = "managed_oauth" | "own_oauth_app" | "user_api_key" | "custom_toolkit" | "no_api_workaround" | "unknown";

/** Composio's toolkit auth list → our auth type, preferring OAuth when the toolkit offers it. */
export function authFromToolkit(auth: string[]): AuthTypeValue {
  if (auth.some((a) => a.includes("OAUTH"))) return "oauth2";
  if (auth.some((a) => /API_KEY|BEARER|TOKEN/.test(a))) return "api_key";
  if (auth.some((a) => a.startsWith("BASIC"))) return "basic";
  return "unknown";
}

/**
 * The simplest working way to connect the app through Composio. Deterministic, so the
 * guide's label always matches the toolkit lookup:
 *  - Composio has the app with managed OAuth → users just click connect.
 *  - Composio has it, keys or passwords accepted → each user pastes their own key.
 *  - Composio has it, OAuth only → register your own OAuth app.
 *  - Composio does not have it → add it yourself (custom toolkit / your own tools).
 *  - No public API → workarounds only.
 */
export function decideRoute(authType: AuthTypeValue, lookup: Pick<ToolkitLookup, "status" | "auth" | "managedOAuth">, modelRoute: RouteValue = "unknown"): RouteValue {
  if (lookup.status === "listed") {
    if (lookup.managedOAuth) return "managed_oauth";
    const keys = lookup.auth.some((a) => /API_KEY|BEARER|TOKEN|BASIC/.test(a) && !a.includes("OAUTH"));
    if (keys && (authType !== "oauth2" || !lookup.auth.some((a) => a.includes("OAUTH")))) return "user_api_key";
    if (lookup.auth.some((a) => a.includes("OAUTH"))) return keys && authType === "api_key" ? "user_api_key" : "own_oauth_app";
    return keys ? "user_api_key" : modelRoute !== "unknown" ? modelRoute : "own_oauth_app";
  }
  if (authType === "no_api") return "no_api_workaround";
  if (lookup.status === "not_listed") return "custom_toolkit";
  // Directory unreachable: trust the model if it picked something, else go by auth type.
  if (modelRoute !== "unknown") return modelRoute;
  return authType === "oauth2" ? "own_oauth_app" : authType === "api_key" || authType === "basic" ? "user_api_key" : "unknown";
}
