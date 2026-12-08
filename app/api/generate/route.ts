import Anthropic from "@anthropic-ai/sdk";
import { generateGuide, type AgentEvent } from "@/lib/agent";
import { saveGenerated, loadGenerated } from "@/lib/store";
import { libraryGuide } from "@/lib/guides";
import { CATALOG, slugify } from "@/lib/catalog";
import { after } from "next/server";
import { runningJob, startJob, getJob, type Job, type JobEvent } from "@/lib/jobs";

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

function friendlyError(err: unknown): string {
  let message = err instanceof Error ? err.message : "Generation failed";
  if (err instanceof Anthropic.RateLimitError) message = "The model API is rate-limited right now. Try again in a minute.";
  else if (err instanceof Anthropic.AuthenticationError) message = "Live generation is misconfigured (the API key was rejected). Library guides still work.";
  else if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) message = "Live generation is paused: the API account behind this deployment is out of credits. Library guides still work.";
  else if (err instanceof Anthropic.APIError) message = `Model API error (${err.status ?? "network"}). Try again.`;
  return message;
}

/** The research run itself. Not tied to the request: closing the page does not stop it. */
function launch(q: string, key: string, libSlug: string | undefined): Job {
  const job = startJob(key, q, async (emit) => {
    try {
      const guide = await generateGuide(q, emit as (e: AgentEvent) => void);
      if (libSlug && guide.slug === libSlug) guide.slug = `${guide.slug}-live`;
      emit({ type: "guide", guide });
      await saveGenerated(guide);
      // also save under the query slug so repeat lookups hit the cache
      if (key !== guide.slug) await saveGenerated({ ...guide, slug: key }).catch(() => {});
      emit({ type: "saved", slug: guide.slug });
    } catch (err) {
      console.error(err);
      emit({ type: "error", message: friendlyError(err) });
    }
  });
  // Keep the run alive after the response ends (on serverless hosts, up to maxDuration).
  after(() => job.done);
  return job;
}

export async function POST(req: Request) {
  const { query, force, job: jobId } = (await req.json().catch(() => ({}))) as { query?: string; force?: boolean; job?: string };
  const q = (query || "").trim().slice(0, 200);
  if (!q && !jobId) return Response.json({ error: "Enter an app name or website." }, { status: 400 });

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      let closed = false;
      const close = () => { if (!closed) { closed = true; try { controller.close(); } catch {} } };
      const send = (e: JobEvent | Record<string, unknown>) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { closed = true; }
      };
      // Replay what the run has done so far, then follow it until it ends or the viewer leaves.
      const follow = (job: Job) => {
        send({ type: "job", id: job.id, query: job.query, startedAt: job.startedAt, serverNow: Date.now() });
        for (const e of job.events) send(e);
        if (job.status !== "running") return close();
        const listener = (e: JobEvent) => { if (e.type === "end") { job.listeners.delete(listener); close(); } else send(e); };
        job.listeners.add(listener);
        req.signal.addEventListener("abort", () => { job.listeners.delete(listener); close(); });
      };

      try {
        if (jobId) {
          const job = getJob(jobId);
          if (job) return follow(job);
          if (!q) { send({ type: "gone" }); return close(); }
        }
        const key = slugify(q);
        const lib = libraryMatch(q);
        if (lib && !force) {
          send({ type: "existing", slug: lib.slug, origin: "library", name: lib.name });
          return close();
        }
        const live = runningJob(key);
        if (live) return follow(live);
        const cached = await loadGenerated(key);
        if (cached && !force && Date.now() - Date.parse(cached.generatedAt) < 7 * 864e5) {
          send({ type: "existing", slug: cached.slug, origin: "live", name: cached.name });
          return close();
        }
        if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
          send({ type: "error", message: "Live generation is not configured on this deployment (missing ANTHROPIC_API_KEY). Library guides still work." });
          return close();
        }
        const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
        const now = Date.now();
        const recent = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
        if (recent.length >= LIMIT) {
          send({ type: "error", message: `Rate limit: ${LIMIT} live generations per hour. Try again later.` });
          return close();
        }
        hits.set(ip, [...recent, now]);
        follow(launch(q, key, lib?.slug));
      } catch (err) {
        console.error(err);
        send({ type: "error", message: friendlyError(err) });
        close();
      }
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
