/**
 * Live research runs that outlive the browser tab that started them.
 *
 * A run is started once per app. Any page can attach to it: it gets every event so far (replayed),
 * then new ones as they happen. Leaving the page only detaches that viewer; the run itself keeps
 * going until it finishes or fails.
 *
 * Where runs live:
 *  - The server copy that started a run holds it in memory and streams it directly.
 *  - With Redis configured (always on Vercel, see README), every event is also appended to Redis,
 *    with a heartbeat. Any other server copy then finds the run by its app ("jobkey:<app>") and
 *    replays and follows it from Redis, so coming back never starts a second, paid run.
 *  - Without Redis (local `next dev`, one process), memory alone is enough.
 */
import type { AgentEvent } from "./agent";
import { kv, kvEnabled, kvPipeline } from "./kv";

export type JobEvent = (AgentEvent | Record<string, unknown>) & { type: string; at?: number };
export type JobStatus = "running" | "done" | "error";

export type JobSummary = {
  id: string;
  query: string;
  startedAt: number;
  status: JobStatus;
  phase: string;
  phaseAt: number; // ms since start when the current phase began
  costUsd: number | null;
  slug: string | null;
  name: string | null;
  error: string | null;
  finishedAt: number | null;
};

/** What Redis holds about a run, besides its event list. `beat` proves the run is still alive. */
export type JobMeta = JobSummary & { key: string; beat: number };

export type Job = JobSummary & {
  key: string;
  events: JobEvent[];
  listeners: Set<(e: JobEvent) => void>;
  done: Promise<void>;
};

const g = globalThis as unknown as { __runwayJobs?: Map<string, Job> };
const jobs: Map<string, Job> = (g.__runwayJobs ??= new Map());
const MAX_EVENTS = 400;
const KEEP_FINISHED_MS = 6 * 3600e3;
/** A running run writes at least this often; older than STALE_MS means its server copy died. */
const BEAT_MS = 10_000;
export const STALE_MS = 75_000;
const TTL_S = 24 * 3600;

const metaKey = (id: string) => `job:${id}`;
const eventsKey = (id: string) => `job:${id}:events`;
const indexKey = (key: string) => `jobkey:${key}`;

function prune() {
  const now = Date.now();
  for (const [id, j] of jobs) if (j.finishedAt && now - j.finishedAt > KEEP_FINISHED_MS) jobs.delete(id);
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

/** The run in progress for this app on this server copy, if any. */
export function runningJob(key: string): Job | undefined {
  for (const j of jobs.values()) if (j.key === key && j.status === "running") return j;
  return undefined;
}

export function summary(j: JobSummary): JobSummary {
  const { id, query, startedAt, status, phase, phaseAt, costUsd, slug, name, error, finishedAt } = j;
  return { id, query, startedAt, status, phase, phaseAt, costUsd, slug, name, error, finishedAt };
}

export const newJobId = (key: string) => `${key.slice(0, 24)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---------- shared (Redis) side ----------

export async function readMeta(id: string): Promise<JobMeta | null> {
  if (!kvEnabled()) return null;
  try {
    const raw = await kv<string | null>(["GET", metaKey(id)]);
    return raw ? (JSON.parse(raw) as JobMeta) : null;
  } catch {
    return null;
  }
}

export const isAlive = (m: JobMeta) => m.status === "running" && Date.now() - m.beat < STALE_MS;

/** The live run for this app on any server copy, if Redis knows one. */
export async function sharedRunningId(key: string): Promise<string | null> {
  if (!kvEnabled()) return null;
  try {
    const id = await kv<string | null>(["GET", indexKey(key)]);
    if (!id) return null;
    const m = await readMeta(id);
    return m && isAlive(m) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Claim this app for a new run, so two server copies never start the same app at once.
 * Returns the id of a live run that already holds the claim, or null when the claim is ours.
 */
export async function claimApp(key: string, id: string): Promise<string | null> {
  if (!kvEnabled()) return null;
  try {
    const ok = await kv<string | null>(["SET", indexKey(key), id, "NX", "EX", 900]);
    if (ok) return null;
    const other = await sharedRunningId(key);
    if (other) return other;
    await kv(["SET", indexKey(key), id, "EX", 900]); // the holder died: take over
    return null;
  } catch {
    return null;
  }
}

/** Events of a run from index `from` on, as stored in Redis. */
export async function readEvents(id: string, from: number): Promise<JobEvent[]> {
  try {
    const raw = await kv<string[]>(["LRANGE", eventsKey(id), from, -1]);
    return (raw || []).map((s) => JSON.parse(s) as JobEvent);
  } catch {
    return [];
  }
}

// ---------- starting a run ----------

/**
 * Start a run. `work` gets an emit function; its events are stored (in memory, and in Redis when
 * configured) and sent to every viewer. The returned job's `done` promise settles when the run has
 * ended and everything is written (pass it to `after()` so the server copy stays up until then).
 */
export function startJob(key: string, query: string, work: (emit: (e: JobEvent) => void) => Promise<void>, id = newJobId(key)): Job {
  prune();
  const startedAt = Date.now();
  const job: Job = {
    id, key, query, startedAt,
    status: "running", phase: "start", phaseAt: 0, costUsd: null, slug: null, name: null, error: null, finishedAt: null,
    events: [], listeners: new Set(), done: Promise.resolve(),
  };

  // Redis writes go through one chain so events land in order; failures never stop the run.
  const shared = kvEnabled();
  let chain: Promise<unknown> = Promise.resolve();
  const meta = (): JobMeta => ({ ...summary(job), key, beat: Date.now() });
  const write = (cmds: (string | number)[][]) => {
    if (!shared) return;
    chain = chain.then(() => kvPipeline(cmds)).catch((e) => console.error("run store:", e instanceof Error ? e.message : e));
  };
  const saveMeta = () => write([["SET", metaKey(id), JSON.stringify(meta()), "EX", TTL_S]]);

  const emit = (e: JobEvent) => {
    const ev = { ...e, at: Date.now() - startedAt } as JobEvent & Record<string, unknown> & { at: number };
    if (ev.type === "phase" && typeof ev.phase === "string") { job.phase = ev.phase; job.phaseAt = ev.at; }
    if (ev.type === "cost" && typeof ev.usd === "number") job.costUsd = ev.usd;
    if (ev.type === "saved" && typeof ev.slug === "string") { job.slug = ev.slug; job.status = "done"; }
    if (ev.type === "guide" && ev.guide && typeof ev.guide === "object") job.name = (ev.guide as { name?: string }).name ?? null;
    if (ev.type === "error" && typeof ev.message === "string") { job.error = ev.message; job.status = "error"; }
    // Cost ticks are frequent: keep the latest only (in memory; Redis keeps them all, they are small).
    if (ev.type === "cost") job.events = job.events.filter((x) => x.type !== "cost");
    job.events.push(ev);
    if (job.events.length > MAX_EVENTS) job.events.splice(1, job.events.length - MAX_EVENTS);
    write([
      ["RPUSH", eventsKey(id), JSON.stringify(ev)],
      ["EXPIRE", eventsKey(id), TTL_S],
      ["SET", metaKey(id), JSON.stringify(meta()), "EX", TTL_S],
    ]);
    for (const l of job.listeners) l(ev);
  };

  jobs.set(job.id, job);
  saveMeta();
  const beat = shared ? setInterval(saveMeta, BEAT_MS) : null;
  job.done = work(emit)
    .catch((err) => emit({ type: "error", message: err instanceof Error ? err.message : "Generation failed" }))
    .finally(async () => {
      if (beat) clearInterval(beat);
      if (job.status === "running") job.status = job.slug ? "done" : "error";
      job.finishedAt = Date.now();
      saveMeta();
      write([["DEL", indexKey(key)]]);
      await chain;
      for (const l of job.listeners) l({ type: "end", at: job.finishedAt - startedAt });
      job.listeners.clear();
    });
  return job;
}
