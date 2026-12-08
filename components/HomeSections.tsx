"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DifficultyMeter, DifficultyPill } from "./GuideView";
import { readIndex, removeFromIndex, type IndexEntry } from "@/lib/progress";

export type LibCard = {
  slug: string;
  name: string;
  category: string;
  difficulty: string;
  firstConnection: string;
  production: string;
  approval: string;
  headline: string;
  managed: string;
  stages: { owner: string; isWait: boolean }[];
};

export type CatItem = { name: string; slug: string; website: string; category: string; managed: boolean; ready: boolean };

const APPROVAL: Record<string, string> = { none: "No review", optional: "Review optional", required_for_public: "Review for public use", required_always: "Review always" };
const OWNER_COLOR: Record<string, string> = { you: "var(--you)", agent: "var(--agent)", provider: "var(--wait)", you_with_agent: "var(--both)" };
const DIFFS = ["easy", "moderate", "hard", "gated"];

function ago(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** Integrations the visitor is tracking in this browser. Renders nothing until mounted, so SSR and client match. */
export function MyIntegrations() {
  const [items, setItems] = useState<IndexEntry[] | null>(null);
  useEffect(() => setItems(readIndex()), []);
  if (!items || items.length === 0) return null;
  return (
    <section id="mine" style={{ marginTop: 28 }}>
      <div className="section-head">
        <div>
          <h2>Your integrations in progress</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Tracked in this browser. Open one to pick up where you left off, or share its status link with your team.</p>
        </div>
      </div>
      <div className="mine">
        {items.map((m) => {
          const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
          return (
            <div key={m.slug} className="mcard">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <Link href={`/guides/${m.slug}`}><b>{m.name}</b></Link>
                <span className="mono small">{pct}%</span>
              </div>
              <div className="bar"><i className={pct === 100 ? "full" : ""} style={{ width: `${pct}%` }} /></div>
              <div className="small" style={{ color: "var(--ink-2)" }}>
                <b>{m.status}</b>{pct < 100 && <> · stage {m.stageNo} of {m.stages}: {m.stage}</>}
              </div>
              <div className="row tiny muted" style={{ justifyContent: "space-between" }}>
                <span>{m.done} of {m.total} steps · updated {ago(m.updatedAt)}</span>
                <span className="row" style={{ gap: 6 }}>
                  <button className="btn xs ghost" onClick={() => { removeFromIndex(m.slug); setItems(readIndex()); }} title="Remove from this list">Hide</button>
                  <Link className="btn xs" href={`/guides/${m.slug}`}>Continue →</Link>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LibraryCards({ guides }: { guides: LibCard[] }) {
  const [diff, setDiff] = useState<string>("all");
  const [view, setView] = useState<"cards" | "table">("cards");
  const shown = diff === "all" ? guides : guides.filter((g) => g.difficulty === diff);
  const count = (d: string) => guides.filter((g) => g.difficulty === d).length;

  return (
    <section id="library" style={{ marginTop: 32 }}>
      <div className="section-head">
        <div>
          <h2>Library: {guides.length} apps with very different setup paths</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Each guide was researched by an agent, probed live, and fact-checked against primary sources. Ordered from self-serve to gated.</p>
        </div>
        <div className="seg-ctl" role="group" aria-label="Layout">
          <button className={view === "cards" ? "on" : ""} onClick={() => setView("cards")} aria-pressed={view === "cards"}>Cards</button>
          <button className={view === "table" ? "on" : ""} onClick={() => setView("table")} aria-pressed={view === "table"}>Compare table</button>
        </div>
      </div>
      <div className="filters" style={{ marginBottom: 14 }}>
        <button className={`fchip ${diff === "all" ? "on" : ""}`} onClick={() => setDiff("all")}>All <span className="n">{guides.length}</span></button>
        {DIFFS.filter(count).map((d) => (
          <button key={d} className={`fchip ${diff === d ? "on" : ""}`} onClick={() => setDiff(d)}>
            <DifficultyMeter d={d} /> {d[0].toUpperCase() + d.slice(1)} <span className="n">{count(d)}</span>
          </button>
        ))}
      </div>

      {view === "cards" ? (
        <div className="cards">
          {shown.map((g) => (
            <Link key={g.slug} href={`/guides/${g.slug}`} className="gcard">
              <div className="top">
                <div>
                  <h3>{g.name}</h3>
                  <div className="tiny muted" style={{ marginTop: 2 }}>{g.category} · {g.managed === "available" ? "Composio managed auth available" : "Bring your own OAuth app"}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <DifficultyPill d={g.difficulty} />
                  <div style={{ marginTop: 6 }}><DifficultyMeter d={g.difficulty} /></div>
                </div>
              </div>
              <p className="hl">{g.headline}</p>
              <div className="times">
                <div><span className="tiny muted">First test</span><b>{g.firstConnection}</b></div>
                <div><span className="tiny muted">Production</span><b>{g.production}</b></div>
              </div>
              <div>
                <div className="tiny muted" style={{ marginBottom: 4 }}>Who does what, in order</div>
                <div className="mini-runway" aria-hidden>
                  {g.stages.map((s, i) => <i key={i} style={{ flex: s.isWait ? 2 : 1, background: OWNER_COLOR[s.owner] }} />)}
                </div>
              </div>
              <div className="foot">
                <span className="pill neutral">{APPROVAL[g.approval]}</span>
                <span className="small" style={{ color: "var(--accent)", fontWeight: 600 }}>Open guide →</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="panel table-scroll">
          <table className="cmp">
            <thead><tr><th>App</th><th>Difficulty</th><th>First test connection</th><th>Production-ready</th><th>Review</th><th>Biggest hurdle</th></tr></thead>
            <tbody>
              {shown.map((g) => (
                <tr key={g.slug}>
                  <td style={{ minWidth: 150 }}><Link href={`/guides/${g.slug}`}><b>{g.name}</b></Link><div className="tiny muted">{g.managed === "available" ? "Composio managed auth available" : "Bring your own OAuth app"}</div></td>
                  <td><DifficultyPill d={g.difficulty} /></td>
                  <td className="small">{g.firstConnection}</td>
                  <td className="small" style={{ minWidth: 150 }}>{g.production}</td>
                  <td className="small">{APPROVAL[g.approval]}</td>
                  <td className="small" style={{ minWidth: 260 }}>{g.headline}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="legend" style={{ marginTop: 12 }}>
        <span><i className="dot" style={{ background: "var(--you)" }} /> You</span>
        <span><i className="dot" style={{ background: "var(--both)" }} /> You + agent</span>
        <span><i className="dot" style={{ background: "var(--agent)" }} /> Agent</span>
        <span><i className="dot" style={{ background: "var(--wait)" }} /> Waiting on provider</span>
      </div>
    </section>
  );
}

export function CatalogBrowser({ items }: { items: CatItem[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "ready" | "managed" | "own">("all");
  const [cat, setCat] = useState("all");
  const cats = useMemo(() => Array.from(new Set(items.map((i) => i.category))).sort(), [items]);
  const shown = items.filter((i) =>
    (filter === "all" || (filter === "ready" && i.ready) || (filter === "managed" && i.managed) || (filter === "own" && !i.managed)) &&
    (cat === "all" || i.category === cat) &&
    (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()) || i.website.includes(q.trim().toLowerCase())),
  );
  const n = {
    all: items.length,
    ready: items.filter((i) => i.ready).length,
    managed: items.filter((i) => i.managed).length,
    own: items.filter((i) => !i.managed).length,
  };
  const FILTERS: [typeof filter, string][] = [["all", "All"], ["ready", "Guide ready"], ["managed", "Composio managed auth"], ["own", "Needs your own app"]];

  return (
    <section id="catalog" style={{ marginTop: 40 }}>
      <div className="section-head">
        <div>
          <h2>The 100-app catalog</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            Apps with a guide open instantly. Click any other app and the agent investigates it live (about 1–3 min). Managed-auth status is from{" "}
            <a href="https://docs.composio.dev/toolkits/managed-auth" target="_blank" rel="noreferrer">Composio&apos;s directory</a>.
          </p>
        </div>
      </div>
      <div className="cat-tools">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter apps…" aria-label="Filter apps" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <div className="filters">
          {FILTERS.map(([id, label]) => (
            <button key={id} className={`fchip ${filter === id ? "on" : ""}`} onClick={() => setFilter(id)}>{label} <span className="n">{n[id]}</span></button>
          ))}
        </div>
      </div>
      <p className="tiny muted" style={{ marginBottom: 8 }}>Showing {shown.length} of {items.length}</p>
      {shown.length === 0 ? (
        <div className="empty">
          No app matches “{q}”. <Link href={`/generate?q=${encodeURIComponent(q.trim())}`}>Investigate “{q.trim()}” with the agent →</Link>
        </div>
      ) : (
        <div className="catalog">
          {shown.map((c) => (
            <Link key={c.slug} href={c.ready ? `/guides/${c.slug}` : `/generate?q=${encodeURIComponent(c.name)}`} className={`cat-item ${c.ready ? "ready" : ""}`}>
              <span className="nm">{c.name}<small>{c.category}</small></span>
              <span className="tag">{c.ready ? "Guide ✓" : c.managed ? "managed · generate" : "own app · generate"}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
