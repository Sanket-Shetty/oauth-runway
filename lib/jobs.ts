/**
 * Live research runs that outlive the browser tab that started them.
 *
 * A run is started once per app and kept in memory on the server. Any page can attach to it:
 * it gets every event so far (replayed), then new ones as they happen. Leaving the page only
 * detaches that viewer; the run itself keeps going until it finishes or fails.
 *
 * In-memory means one server process: fine for `next dev` and a single Node server. On serverless
 * hosts a viewer may land on another instance; the finished guide is still saved by the store,
 * so its link works either way.
 */
import type { AgentEvent } from "./agent";

export type JobEvent = (AgentEvent | Record<string, unknown>) & { type: string; at?: number };
export type JobStatus = "running" | "done" | "error";

export type Job = {
  id: string;
  key: string;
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
  events: JobEvent[];
  listeners: Set<(e: JobEvent) => void>;
  done: Promise<void>;
};

export type JobSummary = Omit<Job, "events" | "listeners" | "done" | "key">;

const g = globalThis as unknown as { __runwayJobs?: Map<string, Job> };
const jobs: Map<string, Job> = (g.__runwayJobs ??= new Map());
const MAX_EVENTS = 400;
const KEEP_FINISHED_MS = 6 * 3600e3;

function prune() {
  const now = Date.now();
  for (const [id, j] of jobs) if (j.finishedAt && now - j.finishedAt > KEEP_FINISHED_MS) jobs.delete(id);
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

/** The run already in progress for this app, if any. */
export function runningJob(key: string): Job | undefined {
  for (const j of jobs.values()) if (j.key === key && j.status === "running") return j;
  return undefined;
}

export function summary(j: Job): JobSummary {
  const { id, query, startedAt, status, phase, phaseAt, costUsd, slug, name, error, finishedAt } = j;
  return { id, query, startedAt, status, phase, phaseAt, costUsd, slug, name, error, finishedAt };
}

/**
 * Start a run. `work` gets an emit function; its events are stored and sent to every viewer.
 * The returned job's `done` promise settles when the run ends (pass it to `after()`).
 */
export function startJob(key: string, query: string, work: (emit: (e: JobEvent) => void) => Promise<void>): Job {
  prune();
  const startedAt = Date.now();
  const job: Job = {
    id: `${key.slice(0, 24)}-${startedAt.toString(36)}`,
    key, query, startedAt,
    status: "running", phase: "start", phaseAt: 0, costUsd: null, slug: null, name: null, error: null, finishedAt: null,
    events: [], listeners: new Set(), done: Promise.resolve(),
  };
  const emit = (e: JobEvent) => {
    const ev = { ...e, at: Date.now() - startedAt } as JobEvent & Record<string, unknown> & { at: number };
    if (ev.type === "phase" && typeof ev.phase === "string") { job.phase = ev.phase; job.phaseAt = ev.at; }
    if (ev.type === "cost" && typeof ev.usd === "number") job.costUsd = ev.usd;
    if (ev.type === "saved" && typeof ev.slug === "string") { job.slug = ev.slug; job.status = "done"; }
    if (ev.type === "guide" && ev.guide && typeof ev.guide === "object") job.name = (ev.guide as { name?: string }).name ?? null;
    if (ev.type === "error" && typeof ev.message === "string") { job.error = ev.message; job.status = "error"; }
    // Cost ticks and the guide body are large or frequent: keep the latest only.
    if (ev.type === "cost") job.events = job.events.filter((x) => x.type !== "cost");
    job.events.push(ev);
    if (job.events.length > MAX_EVENTS) job.events.splice(1, job.events.length - MAX_EVENTS);
    for (const l of job.listeners) l(ev);
  };
  jobs.set(job.id, job);
  job.done = work(emit)
    .catch((err) => emit({ type: "error", message: err instanceof Error ? err.message : "Generation failed" }))
    .finally(() => {
      if (job.status === "running") job.status = job.slug ? "done" : "error";
      job.finishedAt = Date.now();
      for (const l of job.listeners) l({ type: "end", at: job.finishedAt - startedAt });
      job.listeners.clear();
    });
  return job;
}
