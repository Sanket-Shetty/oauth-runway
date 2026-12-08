"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Item = { name: string; slug: string; website: string; ready: boolean };

export default function SearchBox({ items, examples }: { items: Item[]; examples: string[] }) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const norm = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").trim();
  const matches = q.trim().length >= 2
    ? items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase().trim()) || i.website.includes(norm(q))).slice(0, 6)
    : [];
  const go = (value: string) => {
    const v = value.trim();
    if (!v) return;
    const exact = items.find((i) => i.ready && (i.name.toLowerCase() === v.toLowerCase() || i.website === norm(v) || i.slug === v.toLowerCase()));
    if (exact) router.push(`/guides/${exact.slug}`);
    else router.push(`/generate?q=${encodeURIComponent(v)}`);
  };
  return (
    <div style={{ position: "relative", maxWidth: 680 }}>
      <form className="search" role="search" autoComplete="off" suppressHydrationWarning onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="App name or website, e.g. Ghost, umami.is, Rippling" aria-label="App name or website" type="search" spellCheck={false} autoComplete="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" suppressHydrationWarning />
        <button className="btn primary" type="submit">Get guide</button>
      </form>
      {matches.length > 0 && (
        <div className="panel search-pop">
          {matches.map((m) => (
            <button key={m.slug} className="cat-item" style={{ width: "100%", border: 0, borderBottom: "1px solid var(--line)", borderRadius: 0, cursor: "pointer", font: "inherit" }}
              onClick={() => router.push(m.ready ? `/guides/${m.slug}` : `/generate?q=${encodeURIComponent(m.name)}`)}>
              <span>{m.name} <span className="muted small">{m.website}</span></span>
              <span className="tag">{m.ready ? "Guide ready" : "Generate live →"}</span>
            </button>
          ))}
          <button className="cat-item" style={{ width: "100%", border: 0, borderRadius: 0, cursor: "pointer", font: "inherit" }} onClick={() => router.push(`/generate?q=${encodeURIComponent(q.trim())}`)}>
            <span>Research “{q.trim()}” with the agent <span className="tiny muted">· built for apps Composio doesn&apos;t support yet</span></span><span className="tag">live, ~1–3 min</span>
          </button>
        </div>
      )}
      <div className="suggest">
        <span className="small muted">Try an app Composio doesn&apos;t support yet:</span>
        {examples.map((e) => <button key={e} className="chip" onClick={() => go(e)}>{e}</button>)}
      </div>
    </div>
  );
}
