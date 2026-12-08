import Link from "next/link";
import { libraryGuides } from "@/lib/guides";
import { CATALOG } from "@/lib/catalog";
import { recentGenerated } from "@/lib/store";
import SearchBox from "@/components/SearchBox";
import { DifficultyPill } from "@/components/GuideView";
import { CatalogBrowser, LibraryCards, MyIntegrations, type LibCard } from "@/components/HomeSections";
import HowItWorks from "@/components/HowItWorks";
import CoverageSection from "@/components/CoverageSection";
import OngoingResearch from "@/components/OngoingResearch";
import AgentSettings from "@/components/AgentSettings";
import { KeyRound, Clock3, Bot } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function Home() {
  const guides = libraryGuides();
  const ready = new Set(guides.map((g) => g.slug));
  const recent = (await recentGenerated(8)).filter((r) => !ready.has(r.slug));
  const recentSet = new Set(recent.map((r) => r.slug));
  const items = CATALOG.map((c) => ({ ...c, ready: ready.has(c.slug) || recentSet.has(c.slug) }));
  const managedCount = CATALOG.filter((c) => c.managed).length;
  const tests = guides.reduce((n, g) => n + g.evidence.tests.length, 0);
  const claims = guides.reduce((n, g) => n + g.evidence.verification.length, 0);
  const cards: LibCard[] = guides.map((g) => ({
    slug: g.slug, name: g.name, category: g.category, difficulty: g.verdict.difficulty,
    firstConnection: g.verdict.firstConnection, production: g.verdict.production, approval: g.verdict.approval,
    headline: g.verdict.headline, managed: g.composio.managedAuth,
    stages: g.stages.map((s) => ({ owner: s.owner, isWait: s.isWait })),
  }));

  return (
    <div>
      <section className="hero">
        <span className="hero-badge"><b>Agent</b> Researches apps Composio doesn&apos;t support yet</span>
        <h1 style={{ marginTop: 16 }}>Connect apps Composio <span className="grad">doesn&apos;t support yet</span></h1>
        <p className="lede">
          Type any app. The agent checks whether Composio supports it. If not, it writes the steps to add it yourself: how users sign in, what to register, and how long approval takes.
        </p>
        <div style={{ marginTop: 22 }}>
          <SearchBox items={items} examples={["Ghost", "Rippling", "Substack", "Umami", "buttondown.com"]} />
        </div>
        <div className="hero-settings"><AgentSettings /></div>
        <div className="stats-strip">
          <div><b>{CATALOG.length}</b><span>apps in the catalog</span></div>
          <div><b>{guides.length}</b><span>deep, fact-checked guides</span></div>
          <div><b>{tests}</b><span>live endpoint tests run</span></div>
          <div><b>{claims}</b><span>claims checked at the source</span></div>
        </div>
      </section>

      <OngoingResearch />

      <CoverageSection id="coverage" />

      <MyIntegrations />

      <LibraryCards guides={cards} />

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

      <HowItWorks />

      <details className="panel pad more background" style={{ marginTop: 8 }}>
        <summary>Background: why some apps take minutes and others take weeks</summary>
      <section className="grid3" style={{ marginTop: 14 }}>
        <div className="feature-card">
          <div className="ico"><KeyRound size={18} aria-hidden /></div>
          <div className="eyebrow">1 · Do you need your own app?</div>
          <p className="small" style={{ marginTop: 6 }}>
            For {managedCount} of these {CATALOG.length} apps, Composio provides a shared, managed OAuth app, so you can start today. You need your own when you want your brand on the
            consent screen, dedicated rate limits, extra scopes, or a custom instance. The other {CATALOG.length - managedCount} need your own app from day one.
          </p>
        </div>
        <div className="feature-card">
          <div className="ico"><Clock3 size={18} aria-hidden /></div>
          <div className="eyebrow">2 · Scopes set your timeline</div>
          <p className="small" style={{ marginTop: 6 }}>
            Creating the app usually takes minutes. What causes weeks of waiting is the scopes you request: Gmail&apos;s restricted scopes require a security assessment,
            LinkedIn&apos;s organization APIs require partner approval, X requires a paid tier. Each guide flags which scopes trigger review.
          </p>
        </div>
        <div className="feature-card">
          <div className="ico"><Bot size={18} aria-hidden /></div>
          <div className="eyebrow">3 · Agent does the legwork, you sign</div>
          <p className="small" style={{ marginTop: 6 }}>
            Agents research requirements, test endpoints, and draft the scope justifications and reviewer notes. You handle logins, legal terms, payment,
            identity checks and the final submit. Every step is labeled with who does it.
          </p>
        </div>
      </section>
      </details>

      <CatalogBrowser items={items} />
    </div>
  );
}
