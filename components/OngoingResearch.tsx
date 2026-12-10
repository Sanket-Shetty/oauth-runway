"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { EXPECTED_SECONDS, estimate, forgetRun, phaseTitle, readRuns, type MyRun, type Phase } from "@/lib/run-progress";

type Status = {
  id: string; query: string; status: "running" | "done" | "error" | "unknown";
  phase?: Phase; phaseAt?: number; startedAt?: number; slug?: string | null; name?: string | null; error?: string | null;
};

const DAY = 864e5;

/** Live research runs started from this browser, so leaving the run's page never loses it. */
export default function OngoingResearch() {
  const [runs, setRuns] = useState<MyRun[] | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [skew, setSkew] = useState(0); // server clock minus this clock
  const [, tick] = useState(0);

  useEffect(() => {
    const load = () => setRuns(readRuns().filter((r) => Date.now() - r.startedAt < DAY));
    load();
    window.addEventListener("runway:runs", load);
    window.addEventListener("storage", load);
    return () => { window.removeEventListener("runway:runs", load); window.removeEventListener("storage", load); };
  }, []);

  const anyRunning = !runs ? false : runs.some((r) => !status[r.id] || status[r.id].status === "running");

  useEffect(() => {
    if (!runs || runs.length === 0) return;
    let stop = false;
    const poll = async () => {
      const ids = runs.map((r) => r.id).join(",");
      const qs = runs.map((r) => encodeURIComponent(r.query)).join(",");
      const res = await fetch(`/api/jobs?ids=${encodeURIComponent(ids)}&q=${encodeURIComponent(qs)}`, { cache: "no-store" }).catch(() => null);
      const j = res && res.ok ? await res.json().catch(() => null) : null;
      if (stop || !j) return;
      setSkew(Number(j.now) - Date.now() || 0);
      // Merge: a run the server couldn't check this time keeps its last known status.
      setStatus((prev) => ({ ...prev, ...Object.fromEntries((j.jobs as Status[]).map((s) => [s.id, s])) }));
    };
    poll();
    if (!anyRunning) return () => { stop = true; };
    const t = setInterval(poll, 3000);
    const t2 = setInterval(() => tick((n) => n + 1), 1000);
    return () => { stop = true; clearInterval(t); clearInterval(t2); };
  }, [runs, anyRunning]);

  if (!runs || runs.length === 0) return null;

  return (
    <section id="in-progress" className="ongoing" style={{ marginTop: 28 }}>
      <div className="section-head">
        <div>
          <h2>Research in progress</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Apps you asked the agent about. Research keeps running when you leave the page.</p>
        </div>
      </div>
      <div className="mine">
        {runs.map((r) => {
          const s = status[r.id];
          const state = s?.status ?? "running";
          const startedAt = s?.startedAt ?? r.startedAt;
          const secs = Math.max(0, Math.round((Date.now() + skew - startedAt) / 1000));
          const phase = (s?.phase ?? "start") as Phase;
          const phaseSecs = Math.max(0, secs - Math.round((s?.phaseAt ?? 0) / 1000));
          const pct = state === "done" ? 100 : Math.round(estimate(phase, phaseSecs, false));
          const left = Math.max(0, EXPECTED_SECONDS - secs);
          const open = `/generate?q=${encodeURIComponent(r.query)}`;
          return (
            <div key={r.id} className={`mcard run-card ${state}`}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b className="row" style={{ gap: 8 }}>
                  {state === "running" && <span className="spinner" aria-hidden />}
                  {s?.name || r.query}
                </b>
                <span className="mono small">{state === "error" ? "stopped" : state === "unknown" ? "—" : `${pct}%`}</span>
              </div>
              <div className={`bar ${state === "error" ? "err" : ""}`}><i className={state === "done" ? "full" : ""} style={{ width: `${state === "unknown" ? 0 : pct}%` }} /></div>
              <div className="small" style={{ color: "var(--ink-2)" }}>
                {state === "running" && <><b>{phaseTitle(phase)}</b> · {left > 5 ? `about ${left}s left` : "finishing up"}</>}
                {state === "done" && <b>Guide ready</b>}
                {state === "error" && <b style={{ color: "var(--gated)" }}>{s?.error || "The run stopped."}</b>}
                {state === "unknown" && <span className="muted">This server no longer has this run (it may have restarted).</span>}
              </div>
              <div className="row tiny muted" style={{ justifyContent: "space-between" }}>
                <span>Started {secs < 90 ? `${secs}s` : `${Math.round(secs / 60)} min`} ago</span>
                <span className="row" style={{ gap: 6 }}>
                  {state !== "running" && (
                    <button className="btn xs ghost" onClick={() => forgetRun(r.id)} title="Remove from this list">Hide</button>
                  )}
                  {state === "done" && s?.slug ? <Link className="btn xs primary" href={`/guides/${s.slug}`}>Open guide →</Link>
                    : state === "running" ? <Link className="btn xs" href={open}>Watch →</Link>
                    : <Link className="btn xs" href={`${open}&force=1`}>Try again</Link>}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
