"use client";

import { useEffect, useMemo, useState } from "react";
import type { Guide } from "@/lib/schema";

const OWNER_LABEL: Record<string, string> = { you: "You", agent: "Agent", provider: "Provider", you_with_agent: "You + agent" };
const DIFF_LABEL: Record<string, string> = { easy: "Easy · self-serve", moderate: "Moderate · review for public use", hard: "Hard · formal verification", gated: "Gated · access must be granted" };
const APPROVAL_LABEL: Record<string, string> = { none: "No review", optional: "Review optional", required_for_public: "Review required for public use", required_always: "Review always required" };

export function OwnerPill({ owner }: { owner: string }) {
  return <span className={`pill o-${owner}`}>{OWNER_LABEL[owner] ?? owner}</span>;
}

export function DifficultyPill({ d, long }: { d: string; long?: boolean }) {
  return <span className={`pill d-${d}`}>{long ? DIFF_LABEL[d] : d[0].toUpperCase() + d.slice(1)}</span>;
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

function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn" onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1400); }}>
      {ok ? "Copied" : label}
    </button>
  );
}

type Tab = "plan" | "reqs" | "blockers" | "handoff" | "config" | "evidence";

export default function GuideView({ g, shareUrl, mdUrl }: { g: Guide; shareUrl?: string; mdUrl?: string }) {
  const [tab, setTab] = useState<Tab>("plan");
  const key = `runway:${g.slug}:${g.generatedAt}`;
  const [done, setDone] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setDone(JSON.parse(localStorage.getItem(key) || "{}")); } catch { /* ignore */ }
  }, [key]);
  const toggle = (id: string) => {
    const next = { ...done, [id]: !done[id] };
    setDone(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const allSteps = useMemo(() => g.stages.flatMap((s, si) => s.steps.map((st, i) => ({ id: `${si}.${i}`, si, st, stage: s }))), [g]);
  const nextStep = allSteps.find((x) => !done[x.id]);
  const completed = allSteps.filter((x) => done[x.id]).length;
  const currentStage = nextStep?.si ?? g.stages.length;

  const counts = {
    reqs: g.requirements.length + g.scopes.length,
    blockers: g.blockers.length + g.nuances.length,
    handoff: g.drafts.length,
    evidence: g.evidence.sources.length,
  };

  return (
    <div>
      <div className="g-head">
        <div style={{ maxWidth: 760 }}>
          <div className="row small muted" style={{ gap: 8 }}>
            <span>{g.category}</span>·
            <a href={g.website.startsWith("http") ? g.website : `https://${g.website}`} target="_blank" rel="noreferrer">{g.website.replace(/^https?:\/\//, "")}</a>·
            <span className={`pill ${g.origin === "library" ? "neutral" : "o-agent"}`}>{g.origin === "library" ? "Library guide" : "Generated live by agent"}</span>
            <span className="pill neutral">Confidence: {g.evidence.confidence}</span>
          </div>
          <h1 style={{ marginTop: 8 }}>{g.name}</h1>
          <p style={{ fontSize: "1.1rem", marginTop: 6, fontWeight: 550 }}>{g.verdict.headline}</p>
          <p className="muted" style={{ marginTop: 8 }}>{g.summary}</p>
        </div>
        <div className="row no-print">
          {shareUrl && <CopyBtn text={shareUrl} label="Copy share link" />}
          {mdUrl && <a className="btn" href={mdUrl}>Download .md</a>}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 20 }}>
        <div className="pad row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            <DifficultyPill d={g.verdict.difficulty} long />
            <span className="pill neutral">{APPROVAL_LABEL[g.verdict.approval]}</span>
            <span className={`pill ${g.composio.managedAuth === "available" ? "d-easy" : g.composio.managedAuth === "not_available" ? "d-hard" : "neutral"}`}>
              Composio managed auth: {g.composio.managedAuth === "available" ? "available" : g.composio.managedAuth === "not_available" ? "no — bring your own app" : "unknown"}
            </span>
          </div>
          <span className="small muted">Updated {g.generatedAt.slice(0, 10)}</span>
        </div>
        <div className="verdict">
          <div><div className="eyebrow">First test connection</div><div className="v">{g.verdict.firstConnection}</div></div>
          <div><div className="eyebrow">Production-ready</div><div className="v">{g.verdict.production}</div></div>
          <div><div className="eyebrow">Hands-on effort</div><div className="v">{g.verdict.handsOnEffort}</div></div>
          <div><div className="eyebrow">Cost</div><div className="v">{g.verdict.cost ?? "None identified"}</div></div>
        </div>
        <div className="pad" style={{ borderTop: "1px solid var(--line)" }}>
          <div className="eyebrow">Runway · who does what, in order</div>
          <div className="runway">
            {g.stages.map((s, i) => (
              <div key={i} className={`seg o-${s.owner} ${i === currentStage ? "current" : ""}`} style={{ flex: s.isWait ? 2.2 : 1 }} title={`${s.title} — ${s.duration}`}>
                <div className="t">{i + 1}. {s.title}</div>
                <div className="d">{s.duration}</div>
              </div>
            ))}
          </div>
          <div className="legend" style={{ marginTop: 10 }}>
            <span><i className="dot" style={{ background: "var(--you)" }} /> You</span>
            <span><i className="dot" style={{ background: "var(--both)" }} /> You + agent</span>
            <span><i className="dot" style={{ background: "var(--agent)" }} /> Agent</span>
            <span><i className="dot" style={{ background: "var(--wait)" }} /> Waiting on provider</span>
          </div>
          <p className="small" style={{ marginTop: 12, whiteSpace: "pre-line" }}><b>Approval, timeline & cost detail:</b> {g.verdict.approvalDetail}</p>
          <p className="small" style={{ marginTop: 6 }}><b>Composio:</b> {g.composio.note}</p>
        </div>
      </div>

      <div className="tabs no-print" role="tablist">
        {([
          ["plan", "Step-by-step plan", `${completed}/${allSteps.length}`],
          ["reqs", "Requirements & scopes", counts.reqs],
          ["blockers", "Blockers & nuances", counts.blockers],
          ["handoff", "Agent vs you · drafts", counts.handoff],
          ["config", "Config values", null],
          ["evidence", "Evidence", counts.evidence],
        ] as [Tab, string, string | number | null][]).map(([id, label, c]) => (
          <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)} role="tab" aria-selected={tab === id}>
            {label}{c !== null && <span className="count">{c}</span>}
          </button>
        ))}
      </div>

      {tab === "plan" && (
        <div>
          {nextStep ? (
            <div className="next" style={{ marginBottom: 18 }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div className="eyebrow">What to do next · stage {nextStep.si + 1}: {nextStep.stage.title}</div>
                <OwnerPill owner={nextStep.st.owner} />
              </div>
              <p style={{ marginTop: 6, fontWeight: 600, fontSize: "1.05rem" }}>{nextStep.st.text}</p>
              {nextStep.st.detail && <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{nextStep.st.detail}</p>}
              <div className="row" style={{ marginTop: 10 }}>
                {nextStep.st.url && <a className="btn primary" href={nextStep.st.url} target="_blank" rel="noreferrer">Open ↗</a>}
                <button className="btn" onClick={() => toggle(nextStep.id)}>Mark done</button>
              </div>
            </div>
          ) : (
            <div className="callout" style={{ marginBottom: 18 }}>All steps checked off. Progress is saved in this browser only.</div>
          )}
          {g.stages.map((s, si) => {
            const stageDone = s.steps.every((_, i) => done[`${si}.${i}`]);
            return (
              <div key={si} className={`panel stage ${s.isWait ? "wait" : ""} ${stageDone && s.steps.length ? "complete" : ""}`}>
                <div className="stage-head">
                  <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                    <span className="stage-n">{stageDone && s.steps.length ? "✓" : si + 1}</span>
                    <div>
                      <h3>{s.title}</h3>
                      <p className="small muted" style={{ marginTop: 2 }}>{s.summary}</p>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <OwnerPill owner={s.owner} />
                    <div className="small" style={{ marginTop: 4, fontWeight: 600, color: s.isWait ? "var(--wait)" : "var(--ink-2)" }}>{s.duration}</div>
                  </div>
                </div>
                {s.steps.map((st, i) => {
                  const id = `${si}.${i}`;
                  return (
                    <div key={id} className={`step ${done[id] ? "done" : ""}`}>
                      <input type="checkbox" checked={!!done[id]} onChange={() => toggle(id)} aria-label="Mark step done" />
                      <div>
                        <div className="txt">
                          {st.text}
                          {st.url && <> <a href={st.url} target="_blank" rel="noreferrer" className="small">open ↗</a></>}
                          <Src ids={st.sourceIds} g={g} />
                        </div>
                        {st.detail && <div className="detail">{st.detail}</div>}
                      </div>
                      <OwnerPill owner={st.owner} />
                    </div>
                  );
                })}
                <div className="done-when"><b>Done when:</b> {s.doneWhen}</div>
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
                {g.scopes.map((s, i) => (
                  <tr key={i}>
                    <td><code>{s.scope}</code></td>
                    <td>{s.purpose}{s.note && <div className="small muted">{s.note}</div>}</td>
                    <td><span className={`pill ${s.tier === "basic" ? "d-easy" : s.tier === "sensitive" ? "d-moderate" : s.tier === "restricted" ? "d-hard" : s.tier === "gated" ? "d-gated" : "neutral"}`}>{s.tier}</span></td>
                    <td>{s.triggersReview ? <b style={{ color: "var(--hard)" }}>Yes</b> : "No"}</td>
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
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>If you get blocked</h2></div>
            <ul className="list">
              {g.blockers.map((b, i) => (
                <li key={i}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>{b.title}</b>
                    <span className={`pill ${b.likelihood === "common" ? "d-hard" : b.likelihood === "occasional" ? "d-moderate" : "neutral"}`}>{b.likelihood}</span>
                  </div>
                  <p className="small" style={{ marginTop: 6 }}><span className="muted">You see:</span> <span className="mono">{b.symptom}</span></p>
                  <p className="small" style={{ marginTop: 4 }}><span className="muted">Do this:</span> {b.whatToDo}<Src ids={b.sourceIds} g={g} /></p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Nuances that change your setup</h2></div>
            <ul className="list">
              {g.nuances.map((n, i) => <li key={i} className="small">{n.text}<Src ids={n.sourceIds} g={g} /></li>)}
            </ul>
          </div>
        </div>
      )}

      {tab === "handoff" && (
        <div className="stack">
          <div className="grid2">
            <div className="panel pad">
              <div className="row"><OwnerPill owner="agent" /><h3>An agent can do this for you</h3></div>
              <ul className="small" style={{ paddingLeft: 18, marginBottom: 0 }}>{g.handoff.agentCanDo.map((x, i) => <li key={i} style={{ marginTop: 6 }}>{x}</li>)}</ul>
            </div>
            <div className="panel pad">
              <div className="row"><OwnerPill owner="you" /><h3>You need to take over</h3></div>
              <ul className="small" style={{ paddingLeft: 18, marginBottom: 0 }}>{g.handoff.youMustDo.map((x, i) => <li key={i} style={{ marginTop: 6 }}>{x}</li>)}</ul>
            </div>
          </div>
          <h2 style={{ marginTop: 24 }}>Ready-to-paste drafts</h2>
          <p className="small muted">Written by the agent from the provider's requirements. Replace the {"{{placeholders}}"} before you submit.</p>
          {g.drafts.map((d, i) => (
            <div key={i} className="panel draft">
              <div className="pad row" style={{ justifyContent: "space-between" }}>
                <div><h3>{d.title}</h3><p className="small muted">Used in: {d.usedWhere}</p></div>
                <CopyBtn text={d.content} />
              </div>
              <pre>{d.content}</pre>
            </div>
          ))}
        </div>
      )}

      {tab === "config" && (
        <div className="panel">
          <div className="kv">
            <div>Developer console</div><div>{g.config.consoleUrl ? <a href={g.config.consoleUrl} target="_blank" rel="noreferrer">{g.config.consoleUrl}</a> : "—"}</div>
            <div>OAuth docs</div><div>{g.config.docsUrl ? <a href={g.config.docsUrl} target="_blank" rel="noreferrer">{g.config.docsUrl}</a> : "—"}</div>
            <div>Authorize URL</div><div>{g.config.authorizeUrl ? <code>{g.config.authorizeUrl}</code> : "—"}</div>
            <div>Token URL</div><div>{g.config.tokenUrl ? <code>{g.config.tokenUrl}</code> : "—"}</div>
            <div>PKCE</div><div>{g.config.pkce.replace("_", " ")}</div>
            <div>Tokens</div><div>{g.config.refreshTokens}</div>
            <div>Redirect URIs</div><div>{g.config.redirectUri}</div>
            <div>With Composio</div><div>Create an auth config in the Composio dashboard with your client ID and secret, and register the redirect URI the dashboard shows in the provider console. <a href="https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app" target="_blank" rel="noreferrer">Docs ↗</a></div>
          </div>
        </div>
      )}

      {tab === "evidence" && (
        <div className="stack">
          <div className="callout">
            How to read this: <b>tests</b> are requests actually made against the provider (no accounts, no secrets). <b>Claims checked</b> are
            the decision-relevant statements re-checked against primary sources: <i>confirmed</i>, <i>corrected</i> (the first answer was wrong),
            <i>unverified</i> (no primary source found), or <i>contradicted</i> (sources disagree).
          </div>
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
          <div className="panel">
            <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Sources</h2></div>
            <ul className="list">
              {g.evidence.sources.map((s) => (
                <li key={s.id} className="small">
                  <span className="mono muted">[{s.id}]</span> <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{" "}
                  <span className="pill neutral tiny">{s.kind.replace("_", " ")}</span>
                  {s.note && <div className="muted" style={{ marginTop: 2 }}>{s.note}</div>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
