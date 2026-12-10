import Anthropic from "@anthropic-ai/sdk";
import { generateGuide, type AgentEvent, type RunOptions } from "@/lib/agent";
import { hasServerKey } from "@/lib/anthropic";
import { EFFORTS, KEY_HEADER, MODEL_ID, looksLikeKey, type Effort } from "@/lib/models";
import { saveGenerated, loadGenerated } from "@/lib/store";
import { libraryGuide } from "@/lib/guides";
import { CATALOG, slugify } from "@/lib/catalog";
import { after } from "next/server";
import { claimApp, dropClaim, getJob, isAlive, newJobId, readEvents, readMeta, runningJob, sharedRunningId, startJob, STALE_MS, type Job, type JobEvent, type JobMeta } from "@/lib/jobs";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Light abuse guard for a public demo: N generations per IP per hour (per instance).
const hits = new Map<string, number[]>();
const LIMIT = Number(process.env.GENERATIONS_PER_IP_PER_HOUR || 6);
// Runs on a visitor's own key cost this deployment nothing but server time, so they get a higher cap.
const OWN_KEY_LIMIT = Number(process.env.OWN_KEY_GENERATIONS_PER_IP_PER_HOUR || 30);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function libraryMatch(q: string) {
  const s = slugify(q.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
  const host = q.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].toLowerCase();
  const entry = CATALOG.find((c) => c.slug === s || slugify(c.name) === s || c.website === host || c.name.toLowerCase() === q.toLowerCase());
  return entry ? libraryGuide(entry.slug) : undefined;
}

function friendlyError(err: unknown, own: boolean, model?: string): { message: string; code?: string } {
  if (err instanceof Anthropic.RateLimitError) return { message: "The model API is rate-limited right now. Try again in a minute." };
  if (err instanceof Anthropic.AuthenticationError)
    return own
      ? { message: "Your Anthropic API key was rejected. Check it and try again.", code: "bad_key" }
      : { message: "Live generation is misconfigured (the API key was rejected). Library guides still work, or use your own key.", code: "needs_key" };
  if (err instanceof Anthropic.PermissionDeniedError || err instanceof Anthropic.NotFoundError)
    return own ? { message: `Your key can’t use ${model ?? "this model"}. Pick another model.`, code: "bad_model" } : { message: `Model API error (${err.status}). Try again.` };
  if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message))
    return own
      ? { message: "Your Anthropic account is out of credits. Add credits in the Claude Console, or pick a cheaper model.", code: "bad_key" }
      : { message: "Live generation is paused: this deployment’s API account is out of credits. Use your own Anthropic key to keep going.", code: "needs_key" };
  if (err instanceof Anthropic.BadRequestError && own) return { message: `The model API refused the request (${err.message.slice(0, 160)}). Try another model.`, code: "bad_model" };
  if (err instanceof Anthropic.APIError) return { message: `Model API error (${err.status ?? "network"}). Try again.` };
  return { message: err instanceof Error ? err.message : "Generation failed" };
}

/** The research run itself. Not tied to the request: closing the page does not stop it. */
function launch(q: string, key: string, libSlug: string | undefined, run: RunOptions, id: string): Job {
  const job = startJob(key, q, async (emit) => {
    try {
      const guide = await generateGuide(q, emit as (e: AgentEvent) => void, undefined, run);
      if (libSlug && guide.slug === libSlug) guide.slug = `${guide.slug}-live`;
      emit({ type: "guide", guide });
      await saveGenerated(guide);
      // also save under the query slug so repeat lookups hit the cache
      if (key !== guide.slug) await saveGenerated({ ...guide, slug: key }).catch(() => {});
      emit({ type: "saved", slug: guide.slug });
    } catch (err) {
      // Never log the request: it may carry a visitor's key. The SDK error holds only the response.
      console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
      emit({ type: "error", ...friendlyError(err, Boolean(run.apiKey), run.model) });
    }
  }, id);
  // Keep the run alive after the response ends (on serverless hosts, up to maxDuration).
  after(() => job.done);
  return job;
}

export async function POST(req: Request) {
  const { query, force, job: jobId, attachOnly, model, effort } = (await req.json().catch(() => ({}))) as { query?: string; force?: boolean; job?: string; attachOnly?: boolean; model?: string; effort?: string };
  const q = (query || "").trim().slice(0, 200);
  const userKey = (req.headers.get(KEY_HEADER) || "").trim();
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
      // The run lives on another server copy: replay and follow it from shared storage.
      // "followed": streamed until it ended, the viewer left or the time limit (the page reconnects);
      // "missing": Redis doesn't know this run; "unreachable": Redis didn't answer, so say nothing about the run.
      const followShared = async (id: string, waitMs = 0): Promise<"followed" | "missing" | "unreachable"> => {
        let first: JobMeta | null = null;
        const deadline = Date.now() + waitMs;
        try {
          // A run claimed moments ago may not have written its record yet.
          while (!(first = await readMeta(id)) && Date.now() < deadline && !req.signal.aborted) await sleep(500);
        } catch {
          return "unreachable";
        }
        if (!first) return "missing";
        send({ type: "job", id, query: first.query, startedAt: first.startedAt, serverNow: Date.now() });
        let next = 0;
        let misses = 0;
        const until = Date.now() + 270_000; // stay inside maxDuration; the page reconnects after that
        while (!closed && !req.signal.aborted) {
          const events = await readEvents(id, next);
          next += events.length;
          for (const e of events) send(e);
          let m: JobMeta | null;
          try {
            m = await readMeta(id);
            misses = 0;
          } catch {
            if (++misses >= 5) break; // Redis is down: end this stream, the page reconnects
            await sleep(1200);
            continue;
          }
          if (!m || m.status !== "running") {
            for (const e of await readEvents(id, next)) send(e);
            break;
          }
          if (!isAlive(m)) {
            send({ type: "error", message: `The run stopped responding (no update for ${Math.round(STALE_MS / 1000)}s). Start it again.` });
            break;
          }
          if (Date.now() > until) break;
          await sleep(1200);
        }
        close();
        return "followed";
      };

      try {
        if (jobId) {
          const job = getJob(jobId);
          if (job) return follow(job);
          const shared = await followShared(jobId);
          if (shared === "followed") return;
          // Only say a run is gone when Redis answered and doesn't know it; otherwise the page retries.
          if (shared === "unreachable") return close();
          if (!q || attachOnly) { send({ type: "gone" }); return close(); }
        }
        const key = slugify(q);
        const lib = libraryMatch(q);
        if (lib && !force) {
          send({ type: "existing", slug: lib.slug, origin: "library", name: lib.name });
          return close();
        }
        // Coming back to an app that is being researched re-attaches; it never starts a second run.
        const live = runningJob(key);
        if (live) return follow(live);
        const sharedId = await sharedRunningId(key);
        if (sharedId && (await followShared(sharedId)) === "followed") return;
        const cached = await loadGenerated(key);
        if (cached && !force && Date.now() - Date.parse(cached.generatedAt) < 7 * 864e5) {
          send({ type: "existing", slug: cached.slug, origin: "live", name: cached.name });
          return close();
        }
        if (userKey && !looksLikeKey(userKey)) {
          send({ type: "error", code: "bad_key", message: "That doesn’t look like an Anthropic API key (it should start with sk-ant-)." });
          return close();
        }
        if (!userKey && !hasServerKey()) {
          send({ type: "error", code: "needs_key", message: "This deployment has no shared API key. Add your own Anthropic API key to run the agent. Library guides work without one." });
          return close();
        }
        // A visitor's own key may use any model; the deployment's key always uses its configured model.
        const run: RunOptions = userKey
          ? {
              apiKey: userKey,
              model: model && MODEL_ID.test(model) ? model : "claude-haiku-5-5",
              effort: EFFORTS.includes(effort as Effort) ? (effort as Effort) : "low",
            }
          : {};
        const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
        const limit = userKey ? OWN_KEY_LIMIT : LIMIT;
        const bucket = `${userKey ? "own" : "shared"}:${ip}`;
        const now = Date.now();
        const recent = (hits.get(bucket) || []).filter((t) => now - t < 3600e3);
        if (recent.length >= limit) {
          send({ type: "error", message: `Rate limit: ${limit} live generations per hour. Try again later.` });
          return close();
        }
        // Claim the app so two server copies can't start it at once; if another copy won, follow that run.
        const id = newJobId(key);
        const holder = await claimApp(key, id);
        if (holder) {
          const local = getJob(holder);
          if (local) return follow(local);
          if ((await followShared(holder, 15_000)) === "followed") return;
          send({ type: "error", message: "This app is being researched from another tab or server right now. Open it again in a moment." });
          return close();
        }
        // Nothing is awaited from here to launch: check once more that no run for this app started on this
        // server in the meantime (without Redis there is no claim), and that the viewer is still here.
        const started = runningJob(key);
        if (started || req.signal.aborted) {
          void dropClaim(key, id);
          return started ? follow(started) : close();
        }
        hits.set(bucket, [...recent, now]);
        follow(launch(q, key, lib?.slug, run, id));
      } catch (err) {
        console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
        send({ type: "error", ...friendlyError(err, Boolean(userKey)) });
        close();
      }
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
