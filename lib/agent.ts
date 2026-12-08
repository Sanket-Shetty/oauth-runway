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
import { probeApi, probeAuthorize, probeDiscovery, probePage, type ProbeResult } from "./probes";
import { slugify } from "./catalog";
import { authFromToolkit, decideRoute, lookupToolkit, type ToolkitLookup } from "./composio";
import { anthropicClient } from "./anthropic";
import { EFFORTS, modelProfile, type Effort } from "./models";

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

const ENV_MODEL = process.env.OAUTH_RUNWAY_MODEL || "claude-opus-5-5";
const ENV_EFFORT = (EFFORTS.includes(process.env.OAUTH_RUNWAY_EFFORT as Effort) ? process.env.OAUTH_RUNWAY_EFFORT : "medium") as Effort;
const SEARCH_COST = 0.01;

/** Options for one run. Without them the deployment's own key, model and effort are used. */
export type RunOptions = { apiKey?: string; model?: string; effort?: Effort; maxUsd?: number };

/** Everything that depends on the model, worked out once per run. */
function runConfig(o: RunOptions = {}) {
  const model = o.model || ENV_MODEL;
  const p = modelProfile(model);
  const effort = o.effort ?? ENV_EFFORT;
  const searches = Number(process.env.OAUTH_RUNWAY_MAX_SEARCHES || (p.small ? 4 : 6));
  const fetches = Number(process.env.OAUTH_RUNWAY_MAX_FETCHES || (p.small ? 4 : 8));
  const fetchTokens = p.small ? 12000 : 30000;
  const webTools = p.newWebTools
    ? [
        { type: "web_search_20260209" as const, name: "web_search" as const, max_uses: searches },
        { type: "web_fetch_20260209" as const, name: "web_fetch" as const, max_uses: fetches, max_content_tokens: fetchTokens },
      ]
    : [
        { type: "web_search_20250305" as const, name: "web_search" as const, max_uses: searches },
        { type: "web_fetch_20250910" as const, name: "web_fetch" as const, max_uses: fetches, max_content_tokens: fetchTokens },
      ];
  const opts = p.fallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {};
  // The deployment's own key keeps its configured cap; a visitor's key gets the model's default cap.
  const maxUsd = o.maxUsd ?? (o.apiKey ? p.cap : Number(process.env.OAUTH_RUNWAY_MAX_RUN_USD || 0.5));
  return { model, effort, webTools, opts, price: p.price, maxUsd };
}
type RunConfig = ReturnType<typeof runConfig>;

type UsageLike = {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

class Meter {
  inTok = 0; outTok = 0; searches = 0;
  constructor(private cfg: RunConfig) {}
  add(u: UsageLike | undefined) {
    if (!u) return;
    this.inTok += (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    this.outTok += u.output_tokens ?? 0;
    this.searches += u.server_tool_use?.web_search_requests ?? 0;
  }
  usd() {
    const [pi, po] = this.cfg.price;
    // Haiku 5.5 bills prompts over 100K tokens at 5x; FETCH_TOKENS keeps requests under that.
    return (this.inTok * pi + this.outTok * po) / 1e6 + this.searches * SEARCH_COST;
  }
  summary() {
    return `${this.cfg.model} · ${this.inTok.toLocaleString()} in / ${this.outTok.toLocaleString()} out tokens · ${this.searches} searches · ≈ $${this.usd().toFixed(3)}`;
  }
}

const INVESTIGATE_SYSTEM = `You are a connection-setup investigator working for a developer who is building an AI agent product.
Their users will connect a third-party app so the agent can act in it, through Composio. Your job: investigate ONE app
quickly and precisely, then write research notes another writer will turn into a step-by-step guide.

Step 1 — find out HOW a third-party product signs in to this app's API on a user's behalf. Exactly one of:
  - OAuth 2.0 (the user clicks "Allow" on the app's consent screen),
  - API key or personal access token (the user creates a key in the app's settings and pastes it),
  - username + password (basic auth),
  - no public API at all.
  Also note whether the app has an official MCP server (give its URL) — it matters if Composio does not support the app.
  Search the app's developer docs ("<app> API authentication"). If you find no API docs at all, search "<app> API" once more
  before concluding there is no public API; say how sure you are.

Step 2 — research the path for that sign-in type, preferring the provider's own current docs and policy pages:
  OAuth: where to register an OAuth app (console URL, account type, company verification); authorize and token endpoints,
    PKCE, redirect URI rules, token lifetimes; scopes an agent needs and which trigger review; any review / verification /
    marketplace / partner program (when required, what it asks for, how long, cost).
  API key / password: where a user creates the key (exact settings path), which plan or role is needed, key permissions or
    scopes, whether keys expire, rate limits, and whether the API is free or paid.
  No public API: what the app does offer instead — webhooks, email notifications, Zapier / Make / n8n connectors, CSV or
    scheduled exports, an official MCP server — and any terms-of-service limits on automation.
  For every type: paid tiers needed, common blockers with exact error messages and what to do.

Use the probe tools — they make real HTTP requests:
- probe_api_endpoint on the API base URL or a documented endpoint (no credentials): shows the API is real and how it asks for login.
- probe_authorize_endpoint and probe_discovery only for OAuth apps.
- probe_page on the developer console / API settings page (shows if it needs login) and on the main auth doc.
- check_composio_toolkit only if the lookup below found nothing and you know a different name Composio might use.

Rules:
- Be efficient: a handful of targeted searches, open the 3-6 most authoritative pages. Do not wander.
- Distinguish facts from official docs vs community reports (forums, blogs) vs your inference. Never guess silently.
- Final message: research notes in Markdown with sections: Identity (official name, website, category), Sign-in type
  (with evidence), MCP server, Endpoints, Registration / key creation, Scopes or permissions, Review & approval (wait times,
  official or community), Costs, Alternatives (only if no API), Blockers, Uncertainties, Sources (URL + one line on what
  each supports; mark [opened] for pages you fetched).`;

const WRITE_SYSTEM = `You turn research notes into a step-by-step guide (JSON matching the provided schema) for connecting
one app to an AI agent through Composio. The reader is a developer (and sometimes a non-developer manager) who must
decide how much work and waiting stands between them and "any user can connect this app in production", and what to
do next. The app may use OAuth, API keys, a password, or have no public API; Composio may or may not support it yet.

Guidance:
- access.authType: how a product signs in to the app's API (see notes). access.mcpServer: official MCP server URL or null.
  access.plain: 1-2 short sentences a non-developer understands, e.g. "Each user pastes an API key from their Tally
  settings. Composio stores it and the agent can then read and create forms." No jargon.
- composio.toolkit / composio.toolkitUrl: copy the Composio lookup result given below. composio.route: use the route
  given below. composio.note: 1-3 sentences on what that route means for this app.
- The stages MUST follow that route:
  managed_oauth: users click "connect" through Composio, no app registration needed to start. Add optional stages for
    registering your own OAuth app (your brand on the consent screen, own rate limits, extra scopes) if relevant.
  own_oauth_app: register an OAuth app with the provider, create a custom auth config in Composio with its client ID and
    secret, add the redirect URI Composio shows, pass any provider review.
  user_api_key: no app registration. Confirm the plan/role allows API access, set up an API-key auth config in Composio,
    and tell users exactly where to create their key (settings path) and which permissions to give it. Usually no review.
  custom_toolkit: Composio has no toolkit for this app, so the developer adds it: (a) if the app has an MCP server,
    register it in Composio as a custom toolkit (composio.customToolkits.create with its MCP URL and auth scheme);
    (b) otherwise write their own tools that call the app's API and add them to Composio sessions (local tools), or wrap
    the API in a small MCP server and register that. This is developer work: reflect it in handsOnEffort, and note these
    Composio features are new, so check docs.composio.dev.
  no_api_workaround: say plainly there is no direct way to connect. Give the realistic workarounds from the notes
    (webhooks, Zapier/Make, exports, email) and their limits. difficulty "gated". Keep stages minimal and honest.
- summary/verdict: honest bottom line. Separate firstConnection (developer's own test account works), production
  (arbitrary external users can connect, including any review wait), handsOnEffort (active work only), and cost. Use
  ranges. If wait times come from community reports, say so in approvalDetail.
  firstConnection / production / handsOnEffort / cost are displayed in small table cells: keep each to a few words
  (e.g. "20-45 min", "2-6 weeks (app review)", "4-8 hours", "$200/mo API tier"). Put the explanation in approvalDetail.
- difficulty reflects real effort, whatever the sign-in type: easy = self-serve, no review (most API-key apps);
  moderate = review for public use, or you build tools yourself; hard = formal verification / security assessment /
  weeks of waiting; gated = provider must grant access, paid tier or partner program first, or no public API.
- config: for apps that do not use OAuth, set authorizeUrl and tokenUrl to null, pkce "not_applicable", redirectUri
  "Not applicable", and use refreshTokens to describe whether keys expire. scopes: list key permissions or API scopes.
- stages: ordered phases from account creation to production; waiting phases have isWait=true and owner "provider".
  Step owner: "agent" if an AI agent can do it without the developer's login (research, drafting, verifying endpoints),
  "you" if it needs their login, legal acceptance, payment, identity/business verification, or a submit click,
  "you_with_agent" if the agent prepares values and the developer pastes/clicks. Include exact field names/values.
- drafts: 2-3 ready-to-paste texts they will need (app description, scope justification, reviewer notes, user
  instructions for creating an API key, or an email to the provider). Use {{YourProduct}}-style placeholders.
- evidence.sources: only URLs present in the notes or the Composio lookup. id s1, s2... Reference them via sourceIds.
  kind "probe" is not used for web pages. evidence.tests: return an empty array (the system fills it with probes that
  actually ran).
- evidence.verification: 4-6 decision-relevant claims; status "confirmed" only when an [opened] official source
  supports it, "unverified" when only search snippets or community sources support it, "contradicted" when sources
  disagree. evidence.uncertainties: what remains unknown.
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
    name: "probe_api_endpoint",
    description: "Call an API URL with NO credentials and report the HTTP status and any WWW-Authenticate header. A real API answers 401/403; this shows it exists and how it expects to be signed in to. Use the API base URL or a documented GET endpoint.",
    input_schema: {
      type: "object",
      properties: { url: { type: "string", description: "e.g. https://api.example.com/v1/me" } },
      required: ["url"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "check_composio_toolkit",
    description: "Check whether Composio has a ready-made toolkit for this app under other names (e.g. ['twitter'] for X). Returns the toolkit's auth methods. Only use if the lookup in the first message found nothing.",
    input_schema: {
      type: "object",
      properties: { names: { type: "array", items: { type: "string" }, description: "1-3 alternative app names or Composio slugs" } },
      required: ["names"],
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
  if (name === "probe_api_endpoint") {
    const u = safeUrl(input.url);
    if (!u) return "Rejected: url must be a public https URL";
    return probeApi(u);
  }
  if (name === "probe_page") {
    const u = safeUrl(input.url);
    if (!u) return "Rejected: url must be a public https URL";
    return probePage(u, String(input.label || "Page").slice(0, 40));
  }
  return `Unknown tool ${name}`;
}

function toolkitText(t: ToolkitLookup): string {
  if (t.status === "listed" && !t.exact) {
    return `POSSIBLE match: Composio has a toolkit named "${t.name ?? t.slug}" (${t.url}), found from one word of the name only. Composio describes it as: "${t.description ?? "no description"}". It may be a DIFFERENT app with a similar name. Decide from the description: if it is the same app, set composio.toolkit "listed"; if not, set "not_listed". If it is the same app: auth methods ${t.auth.join(", ") || "not stated"}, Composio-managed OAuth ${t.managedOAuth === null ? "not stated" : t.managedOAuth ? "yes" : "no"}.`;
  }
  if (t.status === "listed") {
    return `Composio HAS a ready-made "${t.name ?? t.slug}" toolkit (${t.url}). Auth methods: ${t.auth.join(", ") || "not stated"}. Composio-managed OAuth: ${t.managedOAuth === null ? "not stated" : t.managedOAuth ? "yes" : "no"}.${t.tools ? ` ${t.tools} tools.` : ""}`;
  }
  if (t.status === "not_listed") return `Composio has NO toolkit page under the names ${t.tried.join(", ")}. Treat the app as not yet supported by Composio unless you find it under another name (check_composio_toolkit).`;
  return "Composio's toolkit directory could not be reached; whether Composio supports this app is unknown.";
}

const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();

export async function generateGuide(query: string, emit: (e: AgentEvent) => void, signal?: AbortSignal, run: RunOptions = {}): Promise<Guide> {
  const cfg = runConfig(run);
  const { model: MODEL, effort: EFFORT, webTools: WEB_TOOLS, opts: MODEL_OPTS, maxUsd: MAX_RUN_USD } = cfg;
  const client = anthropicClient(run.apiKey);
  const probes: ProbeResult[] = [];
  const meter = new Meter(cfg);
  const opened = new Map<string, string>(); // norm url -> title
  const searched = new Map<string, string>();

  // ---------- Phase 1: investigate ----------
  emit({ type: "phase", phase: "investigate", message: `Investigating “${query}”` });
  // Code, not the model, checks Composio's toolkit directory (free, and the answer is authoritative).
  let toolkit = await lookupToolkit(query);
  const recordLookup = (t: ToolkitLookup) => {
    probes.push(t.probe);
    emit({ type: "probe", name: t.probe.name, status: t.probe.status, result: t.probe.result, method: t.probe.method });
  };
  recordLookup(toolkit);
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content: `App to investigate: ${query}\nToday's date: ${new Date().toISOString().slice(0, 10)}.\nComposio lookup: ${toolkitText(toolkit)}\nIdentify the app, find how a product signs in to its API, then investigate the setup and approval path for that.`,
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
          if (tu.name === "check_composio_toolkit") {
            const names = ((tu.input as { names?: unknown })?.names as unknown[] | undefined ?? []).filter((n): n is string => typeof n === "string").slice(0, 3);
            const t = await lookupToolkit(...names);
            recordLookup(t);
            if (t.status === "listed" || toolkit.status === "unknown") toolkit = t;
            return { type: "tool_result" as const, tool_use_id: tu.id, content: toolkitText(t), is_error: false };
          }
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
  // The Guide schema is too large for constrained decoding ("compiled grammar is too large"),
  // so the model writes JSON against the schema text and we validate it ourselves,
  // with one repair pass on failure.
  const context = `Today's date: ${new Date().toISOString().slice(0, 10)}. origin must be "live".
Composio lookup (from Composio's toolkit directory, authoritative): ${toolkitText(toolkit)}
composio.toolkit = "${toolkit.status}", composio.toolkitUrl = ${toolkit.url ? `"${toolkit.url}"` : "null"}.
Composio route to use: if the notes show the app's sign-in type is X, the route is: ${(["oauth2", "api_key", "basic", "no_api"] as const).map((a) => `${a} → ${decideRoute(a, toolkit)}`).join("; ")}.
Composio context: with managed auth Composio supplies a shared OAuth app and users connect through a Composio Connect Link; developers bring their own OAuth app for their brand on the consent screen, dedicated rate limits, extra scopes or custom instances, by creating a custom auth config (client ID + secret) and registering the redirect URI the Composio dashboard shows. Auth configs also support API_KEY, BEARER_TOKEN and BASIC, where each user enters their own key or password in the Connect Link form. For apps Composio does not support, developers can register the app's MCP server as a custom toolkit (docs.composio.dev/reference/sdk-reference/typescript/custom-toolkits) or add their own tools to sessions (docs.composio.dev/docs/extending-sessions/local-tools-and-toolkits).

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
  // Composio facts come from the directory lookup, never from the model. Retry with the name the agent identified.
  if (toolkit.status !== "listed" || !toolkit.exact) {
    const again = await lookupToolkit(g.name, g.website);
    if (again.status === "listed" && (again.exact || toolkit.status !== "listed")) { recordLookup(again); toolkit = again; }
  }
  // A one-word match ("Fathom" for "Fathom Analytics") only counts if the agent confirmed it is the same app.
  if (toolkit.status === "listed" && !toolkit.exact && g.composio.toolkit !== "listed") {
    emit({ type: "note", text: `Composio's “${toolkit.name}” toolkit looks like a different app, so it was not used.` });
    toolkit = { ...toolkit, status: "not_listed", url: null, auth: [], managedOAuth: null };
  }
  g.composio.toolkit = toolkit.status;
  g.composio.toolkitUrl = toolkit.url;
  if (toolkit.status === "listed" && toolkit.managedOAuth !== null) g.composio.managedAuth = toolkit.managedOAuth ? "available" : "not_available";
  if (toolkit.status === "not_listed") g.composio.managedAuth = "not_available";
  if (toolkit.status === "listed" && (g.access.authType === "unknown" || g.access.authType === "no_api")) g.access.authType = authFromToolkit(toolkit.auth);
  const route = decideRoute(g.access.authType, toolkit, g.composio.route);
  if (route !== g.composio.route) emit({ type: "note", text: `Set the Composio route to “${route}” to match the toolkit lookup.` });
  g.composio.route = route;
  if (g.access.authType !== "oauth2" && g.config.pkce === "unknown") g.config.pkce = "not_applicable";
  if (toolkit.url && !g.evidence.sources.some((x) => norm(x.url) === norm(toolkit.url!))) {
    g.evidence.sources.push({ id: `s${g.evidence.sources.length + 1}`, title: `Composio toolkit: ${toolkit.name ?? toolkit.slug}`, url: toolkit.url, kind: "composio_docs", note: "Checked live by the system" });
    opened.set(norm(toolkit.url), "Composio toolkit page");
  }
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
