"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import GuideView from "./GuideView";
import type { Guide } from "@/lib/schema";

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
  const started = useRef(false);

  async function run(force = false) {
    setEvents([]); setGuide(null); setSlug(null); setRunning(true); setElapsed(0); setCost(null);
    const t0 = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    try {
      const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, force }) });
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
          if (e.type === "guide") { setGuide(e.guide); continue; }
          if (e.type === "cost") { setCost(Number(e.usd)); continue; }
          if (e.type === "saved") setSlug(e.slug);
          setEvents((prev) => [...prev, e]);
        }
      }
    } catch (err) {
      setEvents((prev) => [...prev, { type: "error", message: (err as Error).message }]);
    } finally {
      clearInterval(timer);
      setRunning(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run(new URLSearchParams(window.location.search).get("force") === "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = {
    searches: events.filter((e) => e.type === "search").length,
    reads: events.filter((e) => e.type === "fetch").length,
    tests: events.filter((e) => e.type === "probe").length,
  };

  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <div className="eyebrow">Live investigation</div>
          <h1 style={{ marginTop: 6 }}>{query}</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            The agent reads the provider&apos;s docs, makes real requests to its OAuth endpoints, and writes a guide. Then a code check
            downgrades any claim whose source it didn&apos;t actually open. Usually takes 1–3 minutes and costs a few cents.
          </p>
        </div>
        <div className="row small">
          {running && <span className="spinner" />}
          <span className="mono">{elapsed}s</span>
          <span className="pill neutral">{counts.searches} searches</span>
          <span className="pill neutral">{counts.reads} pages read</span>
          <span className="pill neutral">{counts.tests} live tests</span>
          {cost !== null && <span className="pill neutral" title="Estimated API cost of this run">≈ ${cost.toFixed(3)}</span>}
        </div>
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <ul className="list log">
          {events.length === 0 && <li><span className="ic"><span className="spinner" /></span><span className="muted">Starting the agent…</span></li>}
          {events.map((e, i) => {
            const [ic, cls] = ICON[e.type] ?? ["·", "neutral"];
            return <li key={i} className={e.type === "phase" ? "phase" : ""}><span className={`ic pill ${cls}`}>{ic}</span><div>{line(e)}</div></li>;
          })}
        </ul>
      </div>
      {!running && events.some((e) => e.type === "error") && (
        <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => run(true)}>Try again</button><Link className="btn" href="/">Back to library</Link></div>
      )}
      {guide && (
        <div style={{ marginTop: 32 }}>
          <div className="callout" style={{ marginBottom: 20 }}>
            Generated live. Check the <b>Evidence</b> tab for what was tested and what is still unverified before relying on wait-time estimates.
            {slug && <> Share it at <Link href={`/guides/${slug}`}>/guides/{slug}</Link>.</>}
          </div>
          <GuideView g={guide} mdUrl={slug ? `/guides/${slug}/md` : undefined} shareUrl={slug ? `${window.location.origin}/guides/${slug}` : undefined} />
        </div>
      )}
    </div>
  );
}
