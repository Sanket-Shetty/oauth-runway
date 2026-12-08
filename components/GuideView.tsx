"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Guide } from "@/lib/schema";
import { decodeProgress, encodeProgress, progressKey, writeIndex } from "@/lib/progress";
import GuideTimeline from "@/components/GuideTimeline";
import { AUTH_LABEL, ROUTE, TOOLKIT_LABEL, connectionOf } from "@/lib/connect";

const OWNER_LABEL: Record<string, string> = { you: "You", agent: "Agent", provider: "Provider", you_with_agent: "You + agent" };
const OWNER_COLOR: Record<string, string> = { you: "var(--you)", agent: "var(--agent)", provider: "var(--wait)", you_with_agent: "var(--both)" };
const DIFF_LABEL: Record<string, string> = { easy: "Easy · self-serve", moderate: "Moderate · review for public use", hard: "Hard · formal verification", gated: "Gated · access must be granted" };
const DIFF_LEVEL: Record<string, number> = { easy: 1, moderate: 2, hard: 3, gated: 4 };
const APPROVAL_LABEL: Record<string, string> = { none: "No review", optional: "Review optional", required_for_public: "Review required for public use", required_always: "Review always required" };
const COMPOSIO_HOW: Record<string, React.ReactNode> = {
  managed_oauth: "Nothing to set up to start: users connect through Composio's Connect Link with Composio's own OAuth app. To show your brand or get your own rate limits, create a custom auth config with your app's client ID and secret.",
  own_oauth_app: "Create a custom auth config in the Composio dashboard with your app's client ID and secret, then add the redirect URI the dashboard shows to your app in the provider console.",
  user_api_key: "Create an auth config that uses an API key (or token / basic auth). Each user then enters their own key in Composio's Connect Link form; Composio stores it and adds it to every request.",
  custom_toolkit: <>Composio has no ready-made toolkit. Register the app&apos;s MCP server as a <a href="https://docs.composio.dev/reference/sdk-reference/typescript/custom-toolkits" target="_blank" rel="noreferrer">custom toolkit</a>, or add <a href="https://docs.composio.dev/docs/extending-sessions/local-tools-and-toolkits" target="_blank" rel="noreferrer">your own tools</a> that call the app&apos;s API. Both are newer Composio features, so check the docs.</>,
  no_api_workaround: "There is nothing to connect directly: the app has no public API. See the steps for workarounds.",
  unknown: "Not confirmed. Check the steps and the Evidence tab.",
};
const TONE_CLASS: Record<string, string> = { you: "o-you", agent: "o-agent", wait: "o-provider", both: "o-you_with_agent", easy: "d-easy", neutral: "neutral" };

export function OwnerPill({ owner }: { owner: string }) {
  return <span className={`pill o-${owner}`}>{OWNER_LABEL[owner] ?? owner}</span>;
}

export function DifficultyPill({ d, long }: { d: string; long?: boolean }) {
  return <span className={`pill d-${d}`}>{long ? DIFF_LABEL[d] : d[0].toUpperCase() + d.slice(1)}</span>;
}

/** Four bars, filled up to the difficulty level. */
export function DifficultyMeter({ d }: { d: string }) {
  const lvl = DIFF_LEVEL[d] ?? 0;
  return (
    <span className={`meter m-${d}`} role="img" aria-label={`Difficulty: ${d}, ${lvl} of 4`}>
      {[1, 2, 3, 4].map((i) => <i key={i} className={i <= lvl ? "on" : ""} />)}
    </span>
  );
}

export function ProgressRing({ pct, size = 64 }: { pct: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="prog-ring" role="img" aria-label={`${pct}% complete`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={pct === 100 ? "var(--easy)" : "var(--accent)"} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dashoffset .5s ease" }} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.24} fontWeight="700" fill="var(--ink)">{pct}%</text>
    </svg>
  );
}

function Src({ ids, g }: { ids: string[]; g: Guide }) {
  if (!ids.length) return null;
  return (
    <span className="src">
      {ids.map((id) => {
        const s = g.evidence.sources.find((x) => x.id === id);
        return s ? <a key={id} href={s.url} target="_blank" rel="noreferrer" title={s.title}>[{id}]</a> : <span key={id}>[{id}]</span>;
      })}
    </span>
  );
}

type Tab = "plan" | "reqs" | "blockers" | "handoff" | "config" | "evidence";
type Mode = "dev" | "plain";
type StepRef = { id: string; si: number; st: Guide["stages"][number]["steps"][number]; stage: Guide["stages"][number] };

export default function GuideView({ g, shareUrl, mdUrl }: { g: Guide; shareUrl?: string; mdUrl?: string }) {
  const [tab, setTab] = useState<Tab>("plan");
  const [mode, setMode] = useState<Mode>("dev");
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [shared, setShared] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showSticky, setShowSticky] = useState(false);
  const boardRef = useRef<HTMLElement>(null);
  const key = progressKey(g.slug, g.generatedAt);

  const allSteps: StepRef[] = useMemo(() => g.stages.flatMap((s, si) => s.steps.map((st, i) => ({ id: `${si}.${i}`, si, st, stage: s }))), [g]);
  const ids = useMemo(() => allSteps.map((x) => x.id), [allSteps]);
  const provider = g.name.split(" (")[0];

  // Progress is browser state: read it after mount so server and client render the same HTML.
  useEffect(() => {
    const m = localStorage.getItem("runway:mode");
    if (m === "plain" || m === "dev") setMode(m);
    const p = new URLSearchParams(window.location.search).get("progress");
    const fromLink = p ? decodeProgress(ids, p) : null;
    if (fromLink) { setDone(fromLink); setShared(true); return; }
    try { setDone(JSON.parse(localStorage.getItem(key) || "{}")); } catch { /* ignore */ }
  }, [key, ids]);

  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShowSticky(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: "-56px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const flash = useCallback((msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2200); }, []);

  const summarize = useCallback((d: Record<string, boolean>) => {
    const completed = allSteps.filter((x) => d[x.id]).length;
    const total = allSteps.length;
    const next = allSteps.find((x) => !d[x.id]);
    const currentStage = next?.si ?? g.stages.length;
    let status: { label: string; tone: string; text: string };
    if (!next) status = { label: "Complete", tone: "easy", text: `Every step is checked off. Your users can connect ${provider}.` };
    else if (completed === 0) status = { label: "Not started", tone: "neutral", text: `Begin with stage 1: ${g.stages[0].title}.` };
    else if (next.st.owner === "provider" || next.stage.isWait) status = { label: `Waiting on ${provider}`, tone: "wait", text: `${next.stage.title}. This usually takes ${next.stage.duration}.` };
    else if (next.st.owner === "agent") status = { label: "Agent's turn", tone: "agent", text: `An agent can take the next step in "${next.stage.title}".` };
    else if (next.st.owner === "you_with_agent") status = { label: "Your turn, agent assists", tone: "both", text: `Next up in "${next.stage.title}". An agent can prepare it; you confirm.` };
    else status = { label: "Your turn", tone: "you", text: `Next up in "${next.stage.title}". This needs someone on your team.` };
    return { completed, total, pct: total ? Math.round((completed * 100) / total) : 0, next, currentStage, status };
  }, [allSteps, g.stages, provider]);

  const s = summarize(done);

  const persist = (next: Record<string, boolean>) => {
    setDone(next);
    if (shared) return;
    localStorage.setItem(key, JSON.stringify(next));
    const sum = summarize(next);
    writeIndex({
      slug: g.slug, name: g.name, done: sum.completed, total: sum.total,
      stage: sum.next ? sum.next.stage.title : "Complete", stageNo: Math.min(sum.currentStage + 1, g.stages.length), stages: g.stages.length,
      status: sum.status.label, updatedAt: new Date().toISOString(),
    });
  };
  const toggle = (id: string) => persist({ ...done, [id]: !done[id] });
  const setStage = (si: number, value: boolean) => {
    const next = { ...done };
    g.stages[si].steps.forEach((_, i) => { next[`${si}.${i}`] = value; });
    persist(next);
  };
  const reset = () => { if (window.confirm("Clear every checked step for this guide?")) { persist({}); flash("Progress cleared"); } };
  const adoptShared = () => {
    setShared(false);
    window.history.replaceState(null, "", window.location.pathname);
    localStorage.setItem(key, JSON.stringify(done));
    const sum = summarize(done);
    writeIndex({ slug: g.slug, name: g.name, done: sum.completed, total: sum.total, stage: sum.next ? sum.next.stage.title : "Complete", stageNo: Math.min(sum.currentStage + 1, g.stages.length), stages: g.stages.length, status: sum.status.label, updatedAt: new Date().toISOString() });
    flash("Saved as your progress");
  };
  const discardShared = () => {
    setShared(false);
    window.history.replaceState(null, "", window.location.pathname);
    try { setDone(JSON.parse(localStorage.getItem(key) || "{}")); } catch { setDone({}); }
  };
  const copy = (text: string, msg: string) => { navigator.clipboard.writeText(text).then(() => flash(msg), () => flash("Copy failed")); };
  const shareStatus = () => {
    const base = shareUrl ?? `${window.location.origin}${window.location.pathname}`;
    copy(`${base}?progress=${encodeProgress(ids, done)}`, "Status link copied. Anyone with it sees this progress.");
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    localStorage.setItem("runway:mode", m);
    if (m === "plain" && !["plan", "blockers", "handoff"].includes(tab)) setTab("plan");
  };
  const jump = (si: number) => {
    setTab("plan");
    setTimeout(() => document.getElementById(`stage-${si}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };

  const plain = mode === "plain";
  const conn = connectionOf(g);
  const oauth = conn.authType === "oauth2";
  const counts = { reqs: g.requirements.length + g.scopes.length, blockers: g.blockers.length + (plain ? 0 : g.nuances.length), handoff: plain ? g.handoff.agentCanDo.length + g.handoff.youMustDo.length : g.drafts.length, evidence: g.evidence.sources.length };
  const tabs = ([
    ["plan", plain ? "Steps" : "Step-by-step plan", `${s.completed}/${s.total}`, true],
    ["reqs", "Requirements & scopes", counts.reqs, !plain],
    ["blockers", plain ? "What could go wrong" : "Blockers & nuances", counts.blockers, true],
    ["handoff", plain ? "Who does what" : "Agent vs you · drafts", counts.handoff, true],
    ["config", "Config values", null, !plain],
    ["evidence", "Evidence", counts.evidence, !plain],
  ] as [Tab, string, string | number | null, boolean][]).filter((t) => t[3]);

  const approvalPlain: Record<string, string> = {
    none: `${provider} does not review apps, so once it is set up anyone can connect.`,
    optional: `A review by ${provider} is optional. You can launch without it, but some features or wider access need it.`,
    required_for_public: `Before people outside your team can connect, ${provider} has to review and approve the app. That review is usually the longest wait.`,
    required_always: `${provider} must approve the app before anyone can use it.`,
  };

  return (
    <div>
      <div className={`sticky-progress no-print ${showSticky ? "show" : ""}`} aria-hidden={!showSticky}>
        <div className="wrap sp-inner">
          <b className="sp-name">{g.name}</b>
          <span className={`pill ${TONE_CLASS[s.status.tone]}`}>{s.status.label}</span>
          <div className="sp-bar"><i style={{ width: `${s.pct}%` }} /></div>
          <span className="mono small">{s.pct}%</span>
          {s.next && <span className="sp-next small muted">Next: {s.next.st.text}</span>}
          {s.next && <button className="btn sm" onClick={() => toggle(s.next!.id)}>Mark done</button>}
        </div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      {shared && (
        <div className="callout row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
          <span>You are viewing progress someone shared with you: <b>{s.pct}% complete</b>, {s.status.label.toLowerCase()}. Changes here are not saved.</span>
          <span className="row"><button className="btn sm primary" onClick={adoptShared}>Save as my progress</button><button className="btn sm" onClick={discardShared}>Show my own</button></span>
        </div>
      )}

      <div className="g-toolbar no-print">
        <div className="g-meta small muted">
          <span>{g.category}</span>
          <span aria-hidden>·</span>
          <a href={g.website.startsWith("http") ? g.website : `https://${g.website}`} target="_blank" rel="noreferrer">{g.website.replace(/^https?:\/\//, "")}</a>
          <span className={`pill ${g.origin === "library" ? "neutral" : "o-agent"}`}>{g.origin === "library" ? "Library guide" : "Generated live"}</span>
        </div>
        <div className="g-controls">
          <div className="seg-ctl view-toggle" role="group" aria-label="View">
            <button className={!plain ? "on" : ""} onClick={() => changeMode("dev")} aria-pressed={!plain}>Developer</button>
            <button className={plain ? "on" : ""} onClick={() => changeMode("plain")} aria-pressed={plain}>Plain English</button>
          </div>
          {shareUrl && <button className="btn sm" onClick={() => copy(shareUrl, "Guide link copied")} title="Copy a link to this guide">Copy link</button>}
          {mdUrl && <a className="btn sm" href={mdUrl} title="Download this guide as Markdown">.md</a>}
        </div>
      </div>

      <div className="g-head">
        <h1>{g.name}</h1>
        <p className="g-headline">{g.verdict.headline}</p>
      </div>

      <section className="panel connect-card" aria-label="How this app connects">
        <div className="cc-route">
          <span className="eyebrow">How it connects</span>
          <b className={`cc-title tone-${ROUTE[conn.route].tone}`}>{ROUTE[conn.route].title}</b>
          <p className="small">{conn.plain}</p>
        </div>
        <div className="cc-facts">
          <div><span className="eyebrow">How users sign in</span><b>{AUTH_LABEL[conn.authType]}</b></div>
          <div>
            <span className="eyebrow">On Composio?</span>
            <b>{conn.toolkitUrl ? <a href={conn.toolkitUrl} target="_blank" rel="noreferrer">{TOOLKIT_LABEL[conn.toolkit]} ↗</a> : TOOLKIT_LABEL[conn.toolkit]}</b>
          </div>
          {conn.mcpServer && <div><span className="eyebrow">MCP server</span><b><a href={conn.mcpServer} target="_blank" rel="noreferrer">Official ↗</a></b></div>}
        </div>
      </section>

      {plain && (
        <div className="panel pad plain-intro" style={{ marginTop: 20 }}>
          <div className="eyebrow">In plain English</div>
          <p style={{ marginTop: 6 }}>
            {conn.route === "managed_oauth" && <>Your users click <b>Connect</b> and approve access on {provider}&apos;s own page. Composio already provides the app that asks for permission, so you can start today. {approvalPlain[g.verdict.approval]}</>}
            {conn.route === "own_oauth_app" && <>To let your product act inside {provider} on behalf of your users, your team registers an <b>OAuth app</b> with {provider}: a listing that says
            who you are and which data you will ask users to share. Users then click <b>Connect</b> and approve. {approvalPlain[g.verdict.approval]}</>}
            {conn.route === "user_api_key" && <>There is no app to register. Each user creates an <b>API key</b> (a password for apps) in their {provider} settings and pastes it in when they connect. {approvalPlain[g.verdict.approval]}</>}
            {conn.route === "custom_toolkit" && <>Composio doesn&apos;t support {provider} yet, so your developers first <b>add it to Composio</b> themselves. That is a few hours to a few days of work.
            After that, {conn.authType === "oauth2" ? `users click Connect and approve access on ${provider}'s page.` : conn.authType === "no_api" ? "see the steps below." : `each user pastes an API key from their ${provider} settings.`}</>}
            {conn.route === "no_api_workaround" && <>{provider} has <b>no public API</b>, so there is no direct way for your product to act inside it. The steps below cover the workarounds and their limits.</>}
            {conn.route === "unknown" && <>{approvalPlain[g.verdict.approval]}</>}
          </p>
          <div className="grid3" style={{ marginTop: 14 }}>
            <div className="fact"><div className="eyebrow">A working test</div><div className="v">{g.verdict.firstConnection}</div></div>
            <div className="fact"><div className="eyebrow">Customers can connect</div><div className="v">{g.verdict.production}</div></div>
            <div className="fact"><div className="eyebrow">Money involved</div><div className="v">{g.verdict.cost ?? "None identified"}</div></div>
          </div>
          <details className="more" style={{ marginTop: 14 }}>
            <summary>Who are &quot;You&quot;, &quot;Agent&quot; and &quot;Provider&quot;?</summary>
            <div className="legend" style={{ marginTop: 10 }}>
              <span><i className="dot" style={{ background: "var(--you)" }} /> <b>You</b>: someone on your team with a {provider} account</span>
              <span><i className="dot" style={{ background: "var(--agent)" }} /> <b>Agent</b>: an AI assistant can do it (research, drafting, testing)</span>
              <span><i className="dot" style={{ background: "var(--wait)" }} /> <b>Provider</b>: waiting on {provider}; nothing to do but wait</span>
            </div>
          </details>
        </div>
      )}

      <section className="panel status-board" ref={boardRef} style={{ marginTop: 20 }} aria-label="Integration progress">
        <div className="sb-top">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">Your integration progress</div>
            <div className="row" style={{ marginTop: 8, gap: 10 }}>
              <span className={`pill lg ${TONE_CLASS[s.status.tone]}`}>{s.status.label}</span>
              <span className="small muted">{s.completed} of {s.total} steps · stage {Math.min(s.currentStage + 1, g.stages.length)} of {g.stages.length}</span>
            </div>
            <p className="sb-text">{s.status.text}</p>
          </div>
          <ProgressRing pct={s.pct} />
        </div>

        <div className="stage-bar" aria-hidden>
          {g.stages.map((st, si) => {
            const n = st.steps.length || 1;
            const d = st.steps.filter((_, i) => done[`${si}.${i}`]).length;
            return (
              <div key={si} className="sb-seg" style={{ flex: st.isWait ? 2 : 1, ["--c" as string]: OWNER_COLOR[st.owner] }} title={`${st.title}: ${d}/${st.steps.length}`}>
                <i style={{ width: `${(d / n) * 100}%` }} />
              </div>
            );
          })}
        </div>

        <ol className="stepper">
          {g.stages.map((st, si) => {
            const stDone = st.steps.length > 0 && st.steps.every((_, i) => done[`${si}.${i}`]);
            const state = stDone ? "done" : si === s.currentStage ? "current" : "todo";
            return (
              <li key={si} className={`st ${state}`}>
                <button onClick={() => jump(si)} title={`Stage ${si + 1}: ${st.title} · ${OWNER_LABEL[st.owner]} · ${st.duration}`}>
                  <span className="node" style={{ ["--c" as string]: OWNER_COLOR[st.owner] }}>{stDone ? "✓" : si + 1}</span>
                  <span className="st-t">{st.title}</span>
                  <span className="st-m"><i className="dot" style={{ background: OWNER_COLOR[st.owner] }} /> {OWNER_LABEL[st.owner]} · {st.duration}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="sb-foot">
          {s.next ? (
            <div className="sb-next">
              <div className="row" style={{ gap: 8 }}><span className="eyebrow">Next step</span><OwnerPill owner={s.next.st.owner} /></div>
              <p style={{ marginTop: 4, fontWeight: 600 }}>{s.next.st.text}</p>
              {s.next.st.detail && !plain && (
                <details className="more mini" style={{ marginTop: 4 }}>
                  <summary>Details</summary>
                  <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{s.next.st.detail}</p>
                </details>
              )}
              <div className="row" style={{ marginTop: 10, gap: 8 }}>
                {s.next.st.url && <a className="btn sm primary" href={s.next.st.url} target="_blank" rel="noreferrer">Open ↗</a>}
                <button className={`btn sm ${s.next.st.url ? "" : "primary"}`} onClick={() => toggle(s.next!.id)}>Mark done</button>
              </div>
            </div>
          ) : (
            <div className="sb-next"><span className="eyebrow">All done</span><p style={{ marginTop: 4, fontWeight: 600 }}>Every step is checked off. 🎉</p></div>
          )}
          <div className="row sb-actions">
            <button className="btn sm" onClick={shareStatus} title="Progress is saved in this browser only. This copies a link that shows a teammate exactly where things stand.">Share status link</button>
            {s.completed > 0 && !shared && <button className="btn sm ghost" onClick={reset}>Reset</button>}
          </div>
        </div>
      </section>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="pad row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            <DifficultyPill d={g.verdict.difficulty} long />
            <span className="pill neutral">{APPROVAL_LABEL[g.verdict.approval]}</span>
          </div>
          <span className="small muted">Updated {g.generatedAt.slice(0, 10)}</span>
        </div>
        <div className="verdict">
          <div><div className="eyebrow">First test connection</div><div className="v">{g.verdict.firstConnection}</div></div>
          <div><div className="eyebrow">Production-ready</div><div className="v">{g.verdict.production}</div></div>
          <div><div className="eyebrow">Hands-on effort</div><div className="v">{g.verdict.handsOnEffort}</div></div>
          <div><div className="eyebrow">Cost</div><div className="v">{g.verdict.cost ?? "None identified"}</div></div>
        </div>
        <details className="pad more" style={{ borderTop: "1px solid var(--line)" }}>
          <summary>More detail: approval, timeline &amp; cost</summary>
          {!plain && <p className="small" style={{ marginTop: 8 }}>{g.summary}</p>}
          <p className="small" style={{ marginTop: 8, whiteSpace: "pre-line" }}>{g.verdict.approvalDetail}</p>
          <p className="small" style={{ marginTop: 6 }}><b>Composio:</b> {g.composio.note}</p>
          <p className="small muted" style={{ marginTop: 6 }}>Confidence: <b>{g.evidence.confidence}</b>. See the Evidence tab for what was tested.</p>
        </details>
      </div>

      <section className="timeline-wrap" aria-label="Projected timeline">
        <GuideTimeline g={g} done={done} />
      </section>

      <div className="tabs no-print" role="tablist">
        {tabs.map(([id, label, c]) => (
          <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)} role="tab" aria-selected={tab === id}>
            {label}{c !== null && <span className="count">{c}</span>}
          </button>
        ))}
      </div>

      {tab === "plan" && (
        <div>
          {g.stages.map((st, si) => {
            const d = st.steps.filter((_, i) => done[`${si}.${i}`]).length;
            const stageDone = st.steps.length > 0 && d === st.steps.length;
            return (
              <div key={si} id={`stage-${si}`} className={`panel stage ${st.isWait ? "wait" : ""} ${stageDone ? "complete" : ""} ${si === s.currentStage ? "current" : ""}`}>
                <div className="stage-head">
                  <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                    <span className="stage-n">{stageDone ? "✓" : si + 1}</span>
                    <div>
                      <h3>{st.title}</h3>
                      <p className="small muted" style={{ marginTop: 2 }}>{st.summary}</p>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <OwnerPill owner={st.owner} />
                    <div className="small" style={{ marginTop: 4, fontWeight: 600, color: st.isWait ? "var(--wait)" : "var(--ink-2)" }}>{st.duration}</div>
                    <div className="mini-bar" title={`${d} of ${st.steps.length} steps done`}><i style={{ width: `${st.steps.length ? (d / st.steps.length) * 100 : 0}%` }} /></div>
                  </div>
                </div>
                {st.steps.map((step, i) => {
                  const id = `${si}.${i}`;
                  const isNext = s.next?.id === id;
                  return (
                    <div key={id} className={`step ${done[id] ? "done" : ""} ${isNext ? "is-next" : ""}`}>
                      <input id={`step-${id}`} type="checkbox" checked={!!done[id]} onChange={() => toggle(id)} aria-label={`Mark done: ${step.text}`} suppressHydrationWarning />
                      <div>
                        <div className="txt">
                          {isNext && <span className="next-tag">Next</span>}
                          <label htmlFor={`step-${id}`}>{step.text}</label>
                          {step.url && <> <a href={step.url} target="_blank" rel="noreferrer" className="small">open ↗</a></>}
                          {!plain && <Src ids={step.sourceIds} g={g} />}
                        </div>
                        {step.detail && (
                          <details className="more mini">
                            <summary>Details</summary>
                            <div className="detail">{step.detail}</div>
                          </details>
                        )}
                      </div>
                      <OwnerPill owner={step.owner} />
                    </div>
                  );
                })}
                <div className="done-when row" style={{ justifyContent: "space-between" }}>
                  <span><b>Done when:</b> {st.doneWhen}</span>
                  {st.steps.length > 0 && <button className="btn sm ghost" onClick={() => setStage(si, !stageDone)}>{stageDone ? "Uncheck stage" : "Mark stage done"}</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "reqs" && (
        <div className="stack">
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Requirements</h2></div>
            <ul className="list">
              {g.requirements.map((r, i) => (
                <li key={i}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>{r.item}</b>
                    <span className={`pill ${r.neededFor === "development" ? "o-agent" : r.neededFor === "production" ? "o-provider" : "neutral"}`}>
                      {r.neededFor === "both" ? "Dev + production" : r.neededFor === "development" ? "Needed to start" : "Needed for production"}
                    </span>
                  </div>
                  <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{r.detail}<Src ids={r.sourceIds} g={g} /></p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel table-scroll">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}>
              <h2>Scopes an agent typically needs</h2>
              <p className="small muted" style={{ marginTop: 4 }}>Request the narrowest set that works. Scopes marked “triggers review” are what decide your timeline.</p>
            </div>
            <table className="cmp">
              <thead><tr><th>Scope</th><th>Used for</th><th>Tier</th><th>Review?</th></tr></thead>
              <tbody>
                {g.scopes.map((sc, i) => (
                  <tr key={i}>
                    <td><code>{sc.scope}</code></td>
                    <td>{sc.purpose}{sc.note && <div className="small muted">{sc.note}</div>}</td>
                    <td><span className={`pill ${sc.tier === "basic" ? "d-easy" : sc.tier === "sensitive" ? "d-moderate" : sc.tier === "restricted" ? "d-hard" : sc.tier === "gated" ? "d-gated" : "neutral"}`}>{sc.tier}</span></td>
                    <td>{sc.triggersReview ? <b style={{ color: "var(--hard)" }}>Yes</b> : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "blockers" && (
        <div className="stack">
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>{plain ? "What could slow you down" : "If you get blocked"}</h2></div>
            <ul className="list">
              {g.blockers.map((b, i) => (
                <li key={i}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>{b.title}</b>
                    <span className={`pill ${b.likelihood === "common" ? "d-hard" : b.likelihood === "occasional" ? "d-moderate" : "neutral"}`}>{b.likelihood}</span>
                  </div>
                  {!plain && <p className="small" style={{ marginTop: 6 }}><span className="muted">You see:</span> <span className="mono">{b.symptom}</span></p>}
                  <p className="small" style={{ marginTop: 4 }}><span className="muted">{plain ? "What to do:" : "Do this:"}</span> {b.whatToDo}{!plain && <Src ids={b.sourceIds} g={g} />}</p>
                </li>
              ))}
            </ul>
          </div>
          {!plain && (
            <div className="panel">
              <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Nuances that change your setup</h2></div>
              <ul className="list">
                {g.nuances.map((n, i) => <li key={i} className="small">{n.text}<Src ids={n.sourceIds} g={g} /></li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {tab === "handoff" && (
        <div className="stack">
          <div className="grid2">
            <div className="panel pad handoff agent">
              <div className="row"><OwnerPill owner="agent" /><h3>An agent can do this for you</h3></div>
              <ul className="small checklist">{g.handoff.agentCanDo.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div className="panel pad handoff you">
              <div className="row"><OwnerPill owner="you" /><h3>You need to take over</h3></div>
              <ul className="small checklist">{g.handoff.youMustDo.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          </div>
          {!plain && (
            <>
              <h2 style={{ marginTop: 24 }}>Ready-to-paste drafts</h2>
              <p className="small muted">Written by the agent from the provider&apos;s requirements. Replace the {"{{placeholders}}"} before you submit.</p>
              {g.drafts.map((d, i) => (
                <div key={i} className="panel draft">
                  <div className="pad row" style={{ justifyContent: "space-between" }}>
                    <div><h3>{d.title}</h3><p className="small muted">Used in: {d.usedWhere}</p></div>
                    <button className="btn sm" onClick={() => copy(d.content, "Draft copied")}>Copy</button>
                  </div>
                  <details className="more draft-body">
                    <summary className="pad">Show draft</summary>
                    <pre>{d.content}</pre>
                  </details>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === "config" && (
        <div className="panel">
          <div className="kv">
            <div>How users sign in</div><div>{AUTH_LABEL[conn.authType]}</div>
            <div>{oauth ? "Developer console" : "API settings / docs"}</div><div>{g.config.consoleUrl ? <a href={g.config.consoleUrl} target="_blank" rel="noreferrer">{g.config.consoleUrl}</a> : "—"}</div>
            <div>{oauth ? "OAuth docs" : "Auth docs"}</div><div>{g.config.docsUrl ? <a href={g.config.docsUrl} target="_blank" rel="noreferrer">{g.config.docsUrl}</a> : "—"}</div>
            {oauth && (
              <>
                <div>Authorize URL</div><div>{g.config.authorizeUrl ? <span className="copyable"><code>{g.config.authorizeUrl}</code><button className="btn xs" onClick={() => copy(g.config.authorizeUrl!, "Authorize URL copied")}>Copy</button></span> : "—"}</div>
                <div>Token URL</div><div>{g.config.tokenUrl ? <span className="copyable"><code>{g.config.tokenUrl}</code><button className="btn xs" onClick={() => copy(g.config.tokenUrl!, "Token URL copied")}>Copy</button></span> : "—"}</div>
                <div>PKCE</div><div>{g.config.pkce.replace("_", " ")}</div>
                <div>Redirect URIs</div><div>{g.config.redirectUri}</div>
              </>
            )}
            <div>{oauth ? "Tokens" : "Do keys expire?"}</div><div>{g.config.refreshTokens}</div>
            <div>MCP server</div><div>{conn.mcpServer ? <a href={conn.mcpServer} target="_blank" rel="noreferrer">{conn.mcpServer}</a> : "None found"}</div>
            <div>With Composio</div><div>{COMPOSIO_HOW[conn.route]}{conn.toolkitUrl && <> <a href={conn.toolkitUrl} target="_blank" rel="noreferrer">Toolkit page ↗</a></>}</div>
          </div>
        </div>
      )}

      {tab === "evidence" && (
        <div className="stack">
          <div className="ev-stats">
            <div><b>{g.evidence.tests.length}</b><span>live tests</span></div>
            <div><b>{g.evidence.verification.filter((v) => v.status === "confirmed").length}</b><span>claims confirmed</span></div>
            <div><b>{g.evidence.verification.filter((v) => v.status === "corrected").length}</b><span>corrected</span></div>
            <div><b>{g.evidence.verification.filter((v) => v.status === "unverified" || v.status === "contradicted").length}</b><span>unverified or disputed</span></div>
            <div><b>{g.evidence.sources.length}</b><span>sources</span></div>
          </div>
          <details className="more callout">
            <summary>How to read this</summary>
            <p style={{ marginTop: 6 }}> <b>tests</b> are requests actually made against the provider (no accounts, no secrets). <b>Claims checked</b> are
            the decision-relevant statements re-checked against primary sources: <i>confirmed</i>, <i>corrected</i> (the first answer was wrong),
            <i> unverified</i> (no primary source found), or <i>contradicted</i> (sources disagree).
            </p>
          </details>
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>What we tested</h2></div>
            <ul className="list">
              {g.evidence.tests.length === 0 && <li className="small muted">No live tests recorded.</li>}
              {g.evidence.tests.map((t, i) => (
                <li key={i}>
                  <div className="row" style={{ justifyContent: "space-between" }}><b>{t.name}</b><span className={`pill s-${t.status}`}>{t.status}</span></div>
                  <p className="tiny mono muted" style={{ marginTop: 4, wordBreak: "break-all" }}>{t.method}</p>
                  <p className="small" style={{ marginTop: 4 }}>{t.result}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Claims checked</h2></div>
            <ul className="list">
              {g.evidence.verification.map((v, i) => (
                <li key={i}>
                  <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
                    <b>{v.claim}</b><span className={`pill s-${v.status}`}>{v.status}</span>
                  </div>
                  <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{v.note}<Src ids={v.sourceIds} g={g} /></p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Still uncertain</h2></div>
            <ul className="list">{g.evidence.uncertainties.map((u, i) => <li key={i} className="small">{u}</li>)}</ul>
          </div>
          <details className="panel more sources-panel">
            <summary className="pad"><h2 style={{ display: "inline" }}>Sources</h2> <span className="small muted">({g.evidence.sources.length})</span></summary>
            <ul className="list" style={{ borderTop: "1px solid var(--line)" }}>
              {g.evidence.sources.map((src) => (
                <li key={src.id} className="small">
                  <span className="mono muted">[{src.id}]</span> <a href={src.url} target="_blank" rel="noreferrer">{src.title}</a>{" "}
                  <span className="pill neutral tiny">{src.kind.replace("_", " ")}</span>
                  {src.note && <div className="muted" style={{ marginTop: 2 }}>{src.note}</div>}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}

      {plain && (
        <p className="small muted" style={{ marginTop: 24 }}>
          How sure are we? Confidence is <b>{g.evidence.confidence}</b>: {g.evidence.tests.length} live tests and {g.evidence.verification.length} claims checked against
          official sources. <button className="linkish" onClick={() => changeMode("dev")}>Switch to Developer view</button> to see the evidence.
        </p>
      )}
    </div>
  );
}
