import Link from "next/link";
import { libraryGuides } from "@/lib/guides";
import { CATALOG } from "@/lib/catalog";
import { recentGenerated } from "@/lib/store";
import SearchBox from "@/components/SearchBox";
import { DifficultyPill } from "@/components/GuideView";

export const dynamic = "force-dynamic";

const APPROVAL: Record<string, string> = { none: "None", optional: "Optional", required_for_public: "For public use", required_always: "Always" };

export default async function Home() {
  const guides = libraryGuides();
  const ready = new Set(guides.map((g) => g.slug));
  const recent = (await recentGenerated(8)).filter((r) => !ready.has(r.slug));
  const recentSet = new Set(recent.map((r) => r.slug));
  const items = CATALOG.map((c) => ({ name: c.name, slug: c.slug, website: c.website, ready: ready.has(c.slug) || recentSet.has(c.slug) }));
  const managedCount = CATALOG.filter((c) => c.managed).length;

  return (
    <div>
      <section className="hero">
        <div className="eyebrow">For developers building AI agents</div>
        <h1 style={{ marginTop: 8 }}>How long until your users can connect the app?</h1>
        <p className="lede">
          Before your agent can act in someone&apos;s Gmail, Salesforce or Shopify, you may need your own OAuth app with that provider,
          and sometimes its approval. Look up an app to get the steps, the likely wait, what blocks approval, and which parts an agent can do for you.
        </p>
        <div style={{ marginTop: 22 }}>
          <SearchBox items={items} examples={["Notion", "Xero", "Zoom", "Pipedrive", "calendly.com"]} />
        </div>
      </section>

      <section id="library" style={{ marginTop: 18 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <div>
            <h2>Library: {guides.length} apps with very different setup paths</h2>
            <p className="small muted" style={{ marginTop: 4 }}>Ordered from self-serve to gated. Each guide was researched by an agent, probed live, and fact-checked against primary sources.</p>
          </div>
        </div>
        <div className="panel table-scroll">
          <table className="cmp">
            <thead>
              <tr><th>App</th><th>Difficulty</th><th>First test connection</th><th>Production-ready</th><th>Review</th><th>Biggest hurdle</th></tr>
            </thead>
            <tbody>
              {guides.map((g) => (
                <tr key={g.slug}>
                  <td style={{ minWidth: 150 }}><Link href={`/guides/${g.slug}`}><b>{g.name}</b></Link><div className="tiny muted">{g.composio.managedAuth === "available" ? "Composio managed auth available" : "Bring your own OAuth app"}</div></td>
                  <td><DifficultyPill d={g.verdict.difficulty} /></td>
                  <td className="small">{g.verdict.firstConnection}</td>
                  <td className="small" style={{ minWidth: 150 }}>{g.verdict.production}</td>
                  <td className="small">{APPROVAL[g.verdict.approval]}</td>
                  <td className="small" style={{ minWidth: 260 }}>{g.verdict.headline}</td>
                </tr>
              ))}
              {guides.length === 0 && <tr><td colSpan={6} className="muted">No library guides yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {recent.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2>Recently generated live</h2>
          <div className="catalog" style={{ marginTop: 12 }}>
            {recent.map((r) => (
              <Link key={r.slug} className="cat-item ready" href={`/guides/${r.slug}`}><span>{r.name}</span><DifficultyPill d={r.difficulty} /></Link>
            ))}
          </div>
        </section>
      )}

      <section className="grid3" style={{ marginTop: 32 }}>
        <div className="panel pad">
          <div className="eyebrow">1 · Do you need your own app?</div>
          <p className="small" style={{ marginTop: 6 }}>
            For {managedCount} of these 100 apps, Composio provides a shared, managed OAuth app, so you can start today. You need your own when you want your brand on the
            consent screen, dedicated rate limits, extra scopes, or a custom instance. The other {CATALOG.length - managedCount} need your own app from day one.
          </p>
        </div>
        <div className="panel pad">
          <div className="eyebrow">2 · Scopes set your timeline</div>
          <p className="small" style={{ marginTop: 6 }}>
            Creating the app usually takes minutes. What causes weeks of waiting is the scopes you request: Gmail&apos;s restricted scopes require a security assessment,
            LinkedIn&apos;s organization APIs require partner approval, X requires a paid tier. Each guide flags which scopes trigger review.
          </p>
        </div>
        <div className="panel pad">
          <div className="eyebrow">3 · Agent does the legwork, you sign</div>
          <p className="small" style={{ marginTop: 6 }}>
            Agents research requirements, test endpoints, and draft the scope justifications and reviewer notes. You handle logins, legal terms, payment,
            identity checks and the final submit. Every step is labeled with who does it.
          </p>
        </div>
      </section>

      <section id="catalog" style={{ marginTop: 36 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <div>
            <h2>The 100-app catalog</h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              Highlighted apps have a guide. Click any other app and the agent investigates it now. Managed-auth status is from{" "}
              <a href="https://docs.composio.dev/toolkits/managed-auth" target="_blank" rel="noreferrer">Composio&apos;s directory</a>.
            </p>
          </div>
        </div>
        <div className="catalog">
          {CATALOG.map((c) => {
            const has = ready.has(c.slug) || recentSet.has(c.slug);
            return (
              <Link key={c.slug} href={has ? `/guides/${c.slug}` : `/generate?q=${encodeURIComponent(c.name)}`} className={`cat-item ${has ? "ready" : ""}`}>
                <span>{c.name}</span>
                <span className="tag">{has ? "Guide ✓" : c.managed ? "managed · generate" : "own app · generate"}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
