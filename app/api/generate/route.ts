import Anthropic from "@anthropic-ai/sdk";
import { generateGuide, type AgentEvent } from "@/lib/agent";
import { saveGenerated, loadGenerated } from "@/lib/store";
import { libraryGuide } from "@/lib/guides";
import { CATALOG, slugify } from "@/lib/catalog";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Light abuse guard for a public demo: N generations per IP per hour (per instance).
const hits = new Map<string, number[]>();
const LIMIT = Number(process.env.GENERATIONS_PER_IP_PER_HOUR || 6);

function libraryMatch(q: string) {
  const s = slugify(q.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
  const host = q.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].toLowerCase();
  const entry = CATALOG.find((c) => c.slug === s || slugify(c.name) === s || c.website === host || c.name.toLowerCase() === q.toLowerCase());
  return entry ? libraryGuide(entry.slug) : undefined;
}

export async function POST(req: Request) {
  const { query, force } = (await req.json().catch(() => ({}))) as { query?: string; force?: boolean };
  const q = (query || "").trim().slice(0, 200);
  if (!q) return Response.json({ error: "Enter an app name or website." }, { status: 400 });

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent | Record<string, unknown>) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        const lib = libraryMatch(q);
        if (lib && !force) {
          send({ type: "existing", slug: lib.slug, origin: "library", name: lib.name });
          return controller.close();
        }
        const cached = await loadGenerated(slugify(q));
        if (cached && !force && Date.now() - Date.parse(cached.generatedAt) < 7 * 864e5) {
          send({ type: "existing", slug: cached.slug, origin: "live", name: cached.name });
          return controller.close();
        }
        if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
          send({ type: "error", message: "Live generation is not configured on this deployment (missing ANTHROPIC_API_KEY). Library guides still work." });
          return controller.close();
        }
        const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
        const now = Date.now();
        const recent = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
        if (recent.length >= LIMIT) {
          send({ type: "error", message: `Rate limit: ${LIMIT} live generations per hour. Try again later.` });
          return controller.close();
        }
        hits.set(ip, [...recent, now]);

        const guide = await generateGuide(q, send, req.signal);
        if (lib && guide.slug === lib.slug) guide.slug = `${guide.slug}-live`;
        send({ type: "guide", guide });
        await saveGenerated(guide);
        // also save under the query slug so repeat lookups hit the cache
        if (slugify(q) !== guide.slug) await saveGenerated({ ...guide, slug: slugify(q) }).catch(() => {});
        send({ type: "saved", slug: guide.slug });
      } catch (err) {
        console.error(err);
        let message = err instanceof Error ? err.message : "Generation failed";
        if (err instanceof Anthropic.RateLimitError) message = "The model API is rate-limited right now. Try again in a minute.";
        else if (err instanceof Anthropic.AuthenticationError) message = "Live generation is misconfigured (the API key was rejected). Library guides still work.";
        else if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) message = "Live generation is paused: the API account behind this deployment is out of credits. Library guides still work.";
        else if (err instanceof Anthropic.APIError) message = `Model API error (${err.status ?? "network"}). Try again.`;
        send({ type: "error", message });
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
