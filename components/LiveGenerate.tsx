"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import GuideView from "./GuideView";
import type { Guide } from "@/lib/schema";
import BackButton from "./BackButton";
import AgentSettings from "./AgentSettings";
import { runRequest } from "@/lib/agent-settings";
import { MODEL_CHOICES } from "@/lib/models";
import { EXPECTED_SECONDS, ORDER, PHASES, estimate, rememberRun, type Phase } from "@/lib/run-progress";

type Ev = Record<string, any> & { type: string };
const ICON: Record<string, [string, string]> = {
  phase: ["●", "neutral"], search: ["S", "o-agent"], results: ["≡", "neutral"], fetch: ["R", "o-agent"],
  probe: ["T", "o-you_with_agent"], note: ["…", "neutral"], error: ["!", "d-gated"], saved: ["✓", "d-easy"],
};

function line(e: Ev): React.ReactNode {
  switch (e.type) {
    case "phase": return <b>{e.message}</b>;
    case "search": return <>Searching the web: <span className="mono">{e.query}</span></>;
    case "results": return <span className="muted">{e.count} results{e.top?.length ? ": " : ""}{e.top?.map((t: any, i: number) => <span key={i}>{i ? " · " : ""}<a href={t.url} target="_blank" rel="noreferrer">{(t.title || t.url).slice(0, 60)}</a></span>)}</span>;
    case "fetch": return <>Reading <a href={e.url} target="_blank" rel="noreferrer" className="mono" style={{ wordBreak: "break-all" }}>{e.url}</a></>;
    case "probe": return <>Live test · {e.name} <span className={`pill s-${e.status}`}>{e.status}</span><div className="small muted" style={{ marginTop: 2, wordBreak: "break-word" }}>{e.result}</div></>;
    case "note": return <span className="muted">{e.text}</span>;
    case "error": return <b style={{ color: "var(--gated)" }}>{e.message}</b>;
    case "saved": return <>Saved. Shareable link: <Link href={`/guides/${e.slug}`}>/guides/{e.slug}</Link></>;
    default: return null;
  }
}

export default function LiveGenerate({ query }: { query: string }) {
  const [events, setEvents] = useState<Ev[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [cost, setCost] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("start");
  const [phaseAt, setPhaseAt] = useState(0);
  const [jobId, setJobId] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const t0 = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const reconnects = useRef(0);

  /**
   * Start or watch the research. `attach` = re-connect to a known run only (never start a new one):
   * used when the stream ends early, e.g. a serverless time limit or a dropped connection.
   */
  async function run(force = false, attach?: string) {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setEvents([]); setGuide(null); setSlug(null); setRunning(true); setElapsed(0); setCost(null); setPhase("start"); setPhaseAt(0); setJobId(null);
    t0.current = Date.now();
    if (!attach) reconnects.current = 0;
    let ended = false;
    let again: string | null = null;
    let id: string | null = attach ?? null;
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - t0.current) / 1000)), 1000);
    try {
      const r = runRequest();
      setWho(r.own ? `Your key · ${MODEL_CHOICES.find((m) => m.id === r.model)?.label ?? r.model}` : null);
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json", ...r.headers },
        body: JSON.stringify(attach ? { query, job: attach, attachOnly: true } : { query, force, ...r.body }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        setEvents([{ type: "error", message: j.error || `Request failed (${res.status})` }]);
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const e = JSON.parse(p.slice(6)) as Ev;
          if (e.type === "existing") { window.location.href = `/guides/${e.slug}`; return; }
          if (e.type === "job") {
            // The run lives on the server; this page is only a viewer. Time is counted from the run's start.
            t0.current = Date.now() - Math.max(0, Number(e.serverNow) - Number(e.startedAt));
            setElapsed(Math.round((Date.now() - t0.current) / 1000));
            setJobId(e.id);
            id = e.id;
            rememberRun({ id: e.id, query, startedAt: Number(e.startedAt) });
            continue;
          }
          if (e.type === "guide") { setGuide(e.guide); continue; }
          if (e.type === "cost") { setCost(Number(e.usd)); continue; }
          if (e.type === "phase" && ORDER.includes(e.phase)) { setPhase(e.phase as Phase); setPhaseAt(Math.round(Number(e.at ?? Date.now() - t0.current) / 1000)); }
          if (e.type === "saved") { setSlug(e.slug); ended = true; }
          if (e.type === "error") ended = true;
          if (e.type === "gone") { ended = true; setEvents((prev) => [...prev, { type: "error", message: "This run is no longer available. Start it again." }]); continue; }
          setEvents((prev) => [...prev, e]);
        }
      }
      // The stream closed while the run is still going: watch it again (it keeps running on the server).
      if (!ended && id && !ctrl.signal.aborted && reconnects.current < 30) {
        reconnects.current += 1;
        again = id;
        const target = id;
        setTimeout(() => { if (abort.current === ctrl && !ctrl.signal.aborted) run(false, target); }, 1000);
        return;
      }
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (id && reconnects.current < 30) {
        reconnects.current += 1;
        again = id;
        const target = id;
        setTimeout(() => { if (abort.current === ctrl && !ctrl.signal.aborted) run(false, target); }, 2000);
        return;
      }
      setEvents((prev) => [...prev, { type: "error", message: (err as Error).message }]);
    } finally {
      clearInterval(timer);
      if (!ctrl.signal.aborted && abort.current === ctrl && !again) setRunning(false);
    }
  }

  useEffect(() => {
    // No run-once guard: in dev, React mounts twice and the first viewer is aborted. Re-requesting is
    // safe because the server re-attaches to the run already in progress for this app.
    run(new URLSearchParams(window.location.search).get("force") === "1");
    // Leaving the page only stops watching; the run itself keeps going on the server.
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const failed = !running && events.some((e) => e.type === "error");
  const pct = Math.round(estimate(phase, Math.max(0, elapsed - phaseAt), !!slug || (!running && !!guide)));
  const curIdx = ORDER.indexOf(phase);
  const left = Math.max(0, EXPECTED_SECONDS - elapsed);
  const counts = {
    searches: events.filter((e) => e.type === "search").length,
    reads: events.filter((e) => e.type === "fetch").length,
    tests: events.filter((e) => e.type === "probe").length,
  };

  const lastError = [...events].reverse().find((e) => e.type === "error");
  const errorMsg = lastError?.message as string | undefined;
  // Missing, wrong or out-of-credit key, or a model the key can't use: the fix is in the key settings.
  const keyIssue = failed && ["needs_key", "bad_key", "bad_model"].includes(String(lastError?.code));
  const nothingRan = keyIssue && !jobId;
  const finished = pct >= 100 && !failed;

  return (
    <div>
      <div className="gen-top">
        <BackButton />
        <div className="eyebrow">Live research</div>
      </div>
      <h1 style={{ marginTop: 6 }}>{query}</h1>
      {!finished && <p className="muted" style={{ marginTop: 6 }}>The agent checks whether Composio supports this app. If it doesn’t, it works out how to add the app yourself, then writes the step-by-step guide. This usually takes 1–3 minutes.</p>}

      {!nothingRan && <div className="panel pad" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b className="row" style={{ gap: 8 }}>
            {running && <span className="spinner" />}
            {failed ? "Stopped" : finished ? "Guide ready" : `Step ${Math.max(1, Math.min(curIdx, 4))} of 4 · ${PHASES[Math.max(0, Math.min(curIdx, 4) - 1)].title}`}
          </b>
          <span className="mono small">{pct}%</span>
        </div>
        <div className={`big-bar ${pct >= 100 ? "done" : ""} ${failed ? "err" : ""}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} title="Estimated from the agent's current phase">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="gen-meta">
          <span>{failed ? "The run stopped." : finished ? `Finished in ${elapsed}s` : running ? (left > 5 ? `About ${left}s left` : "Finishing up…") : "Starting…"}</span>
          <span className="mono">{who && <span className="who">{who} · </span>}{elapsed}s{cost !== null && <> · ≈ ${cost.toFixed(3)}</>}</span>
        </div>
        {!finished && !failed && (
          <div className="phase-track">
            {PHASES.map((p, i) => {
              const idx = i + 1;
              const state = idx < curIdx ? "done" : idx === curIdx ? "active" : "";
              return (
                <div key={p.id} className={`ph ${state}`}>
                  <span className="node">{state === "done" ? "✓" : state === "active" ? <span className="spinner" style={{ width: 12, height: 12 }} /> : idx}</span>
                  <div><div className="t">{p.title}</div><div className="d">{p.desc}</div></div>
                </div>
              );
            })}
          </div>
        )}
        {running && jobId && (
          <p className="leave-note small">
            You can leave this page. Research keeps running, and you’ll find it on the <Link href="/#in-progress">home page</Link> under “Research in progress”.
          </p>
        )}
      </div>}

      {failed && !keyIssue && (
        <div className="callout" style={{ marginTop: 12 }}>
          <b>{errorMsg || "Something went wrong."}</b>
          <div className="row" style={{ marginTop: 10 }}><button className="btn sm primary" onClick={() => run(true)}>Try again</button><Link className="btn sm" href="/">Back to home</Link></div>
        </div>
      )}

      {keyIssue && (
        <div className="callout key-callout" style={{ marginTop: 16 }}>
          <b>{errorMsg}</b>
          <AgentSettings defaultOpen cta="Save key" />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn sm primary" onClick={() => run(true)}>Start research</button>
            <Link className="btn sm" href="/">Back to home</Link>
          </div>
        </div>
      )}

      {/* The raw activity log is for the curious: closed unless someone opens it. */}
      {!nothingRan && <details className="panel run-log" style={{ marginTop: 12 }}>
        <summary>
          <span>Activity log <span className="small muted" style={{ fontWeight: 400 }}>({events.length} events)</span></span>
          <span className="run-stats small">
            <span className="pill neutral">{counts.searches} searches</span>
            <span className="pill neutral">{counts.reads} pages read</span>
            <span className="pill neutral">{counts.tests} live tests</span>
          </span>
        </summary>
        <ul className="list log">
          {events.length === 0 && <li><span className="ic"><span className="spinner" /></span><span className="muted">Starting the agent…</span></li>}
          {events.map((e, i) => {
            const [ic, cls] = ICON[e.type] ?? ["·", "neutral"];
            return <li key={i} className={e.type === "phase" ? "phase" : ""}><span className={`ic pill ${cls}`}>{ic}</span><div>{line(e)}</div></li>;
          })}
        </ul>
      </details>}

      {guide && (
        <div style={{ marginTop: 32 }}>
          <div className="callout small" style={{ marginBottom: 20 }}>
            Generated live, so wait times are less certain than in library guides. {slug && <>Permanent link: <Link href={`/guides/${slug}`}>/guides/{slug}</Link></>}
          </div>
          <GuideView g={guide} mdUrl={slug ? `/guides/${slug}/md` : undefined} shareUrl={slug ? `${window.location.origin}/guides/${slug}` : undefined} />
        </div>
      )}
    </div>
  );
}
