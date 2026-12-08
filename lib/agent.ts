/**
 * Live guide generation.
 *
 * Phase 1 — investigate: Claude searches and reads the provider's docs, and
 *   calls our probe tools to hit the real authorize endpoint, discovery
 *   document and developer console. Every action is streamed to the UI.
 * Phase 2 — write: Claude turns its notes into a Guide (structured output).
 * Phase 3 — check: code, not the model, fills `evidence.tests` with the probes
 *   that really ran, and downgrades any "confirmed" claim whose sources the
 *   agent never opened.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { Guide } from "./schema";
import { probeAuthorize, probeDiscovery, probePage, type ProbeResult } from "./probes";
import { composioManagedStatus, slugify } from "./catalog";

export type AgentEvent =
  | { type: "phase"; phase: "investigate" | "write" | "check" | "done"; message: string }
  | { type: "search"; query: string }
  | { type: "results"; count: number; top: { title: string; url: string }[] }
  | { type: "fetch"; url: string; title?: string; ok: boolean }
  | { type: "probe"; name: string; status: ProbeResult["status"]; result: string; method: string }
  | { type: "note"; text: string }
  | { type: "guide"; guide: Guide }
  | { type: "error"; message: string };

const MODEL = process.env.OAUTH_RUNWAY_MODEL || "claude-opus-5-5";
const BETAS = ["server-side-fallback-2026-07-01"];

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
  const client = new Anthropic();
  const probes: ProbeResult[] = [];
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
        max_tokens: 32000,
        betas: BETAS,
        fallbacks: "default",
        system: INVESTIGATE_SYSTEM,
        output_config: { effort: "medium" },
        tools: [
          { type: "web_search_20260209", name: "web_search", max_uses: 6 },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: 8, max_content_tokens: 30000 },
          ...probeTools,
        ],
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
        if (t.length < 600) emit({ type: "note", text: t });
      }
    });
    const msg = await stream.finalMessage();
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
  if (!notes.trim()) throw new Error("Investigation ended without notes. Try again or rephrase the app name.");

  // ---------- Phase 2: write ----------
  emit({ type: "phase", phase: "write", message: "Writing the guide from the evidence" });
  const openedList = [...opened.entries()].map(([u, t]) => `- [opened] https://${u} — ${t}`).join("\n") || "- (none)";
  const probeList = probes.map((p) => `- [${p.status}] ${p.name}: ${p.method} → ${p.result}`).join("\n") || "- (no probes ran)";
  const managedGuess = composioManagedStatus(query);
  const writeStream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 48000,
      betas: BETAS,
      fallbacks: "default",
      system: WRITE_SYSTEM,
      output_config: { effort: "medium", format: zodOutputFormat(Guide) },
      messages: [
        {
          role: "user",
          content: `Today's date: ${new Date().toISOString().slice(0, 10)}. origin must be "live".
Composio managed auth lookup for "${query}": ${managedGuess} (from Composio's managed OAuth directory; "unknown" means not in the managed list — likely bring-your-own-app, but say so cautiously). Composio context: with managed auth Composio supplies a shared OAuth app; developers bring their own app for their own brand on the consent screen, dedicated rate limits, extra scopes, faster polling triggers, or custom instances; with their own app they create an auth config in the Composio dashboard and register the redirect URI shown there.

Pages the agent actually opened:
${openedList}

Probes that actually ran:
${probeList}

Research notes:
${notes}`,
        },
      ],
    },
    { signal },
  );
  const written = await writeStream.finalMessage();
  if (written.stop_reason === "refusal") throw new Error("The model declined to write this guide.");
  if (written.stop_reason === "max_tokens") throw new Error("Guide was too long to finish. Try again.");
  const text = written.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  const parsed = Guide.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("Generated guide did not match the schema: " + parsed.error.issues[0]?.message);
  const g = parsed.data;

  // ---------- Phase 3: check (deterministic) ----------
  emit({ type: "phase", phase: "check", message: "Checking claims against what was actually opened and tested" });
  g.origin = "live";
  g.generatedAt = new Date().toISOString();
  g.slug = slugify(g.name || query) || slugify(query);
  if (managedGuess === "available") g.composio.managedAuth = "available";
  g.evidence.tests = probes; // only what really ran
  const byId = new Map(g.evidence.sources.map((s) => [s.id, s]));
  let downgraded = 0;
  for (const v of g.evidence.verification) {
    if (v.status !== "confirmed") continue;
    const wasOpened = v.sourceIds.some((id) => {
      const s = byId.get(id);
      return s && opened.has(norm(s.url));
    });
    if (!wasOpened) {
      v.status = "unverified";
      v.note += " (Downgraded automatically: the agent cited this source but did not open it during the run.)";
      downgraded++;
    }
  }
  for (const s of g.evidence.sources) {
    const seen = opened.has(norm(s.url)) ? "opened by agent" : searched.has(norm(s.url)) ? "seen in search results only" : "cited from notes, not opened";
    s.note = s.note ? `${s.note} · ${seen}` : seen;
  }
  if (downgraded) emit({ type: "note", text: `Downgraded ${downgraded} claim(s) to “unverified” because their sources were never opened.` });
  emit({ type: "phase", phase: "done", message: "Guide ready" });
  return g;
}
