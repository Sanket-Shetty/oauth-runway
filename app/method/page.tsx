import Link from "next/link";
import CoverageSection from "@/components/CoverageSection";
import BackButton from "@/components/BackButton";
import fs from "node:fs";
import path from "node:path";
import { libraryGuides } from "@/lib/guides";

type Audit = { auditedAt: string; method: string; items: { slug: string; claim: string; location: string; result: "holds" | "needs_fix" | "cannot_verify"; finding: string; sourceUrl: string; sourceTitle: string; fixed?: boolean }[] };
function loadAudit(): Audit | null {
  const f = path.join(process.cwd(), "data/audit.json");
  try { return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; } catch { return null; }
}
const AUDIT_CLS = { holds: "s-confirmed", needs_fix: "s-contradicted", cannot_verify: "s-unverified" } as const;

export const dynamic = "force-dynamic";
export const metadata = { title: "How guides are made · OAuth Runway" };

export default function Method() {
  const guides = libraryGuides();
  const tests = guides.flatMap((g) => g.evidence.tests.map((t) => ({ ...t, app: g.name, slug: g.slug })));
  const ver = guides.flatMap((g) => g.evidence.verification.map((v) => ({ ...v, app: g.name, slug: g.slug })));
  const by = (s: string) => ver.filter((v) => v.status === s);
  const tCount = (s: string) => tests.filter((t) => t.status === s).length;
  const srcCount = guides.reduce((n, g) => n + g.evidence.sources.length, 0);
  const audit = loadAudit();
  const official = guides.reduce((n, g) => n + g.evidence.sources.filter((s) => s.kind === "official_docs" || s.kind === "provider_policy").length, 0);

  return (
    <div className="stack" style={{ maxWidth: 940 }}>
      <div>
        <div className="page-back"><BackButton /></div>
        <div className="eyebrow">Method & evidence</div>
        <h1 style={{ marginTop: 6 }}>How these guides are made, and how far to trust them</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          The agent is built for apps Composio doesn&apos;t support yet: it finds out how the app signs users in and writes the steps to add it to Composio yourself.
        </p>
        <p className="muted" style={{ marginTop: 8 }}>
          Every guide separates three kinds of knowledge: what we <b>tested</b> against the provider, what <b>official sources</b> say,
          and what is still <b>uncertain</b>. Wait times for provider review are the least certain part. They mostly come from community reports, and each guide says so.
        </p>
      </div>

      <CoverageSection compact />

      <div className="grid3">
        <div className="panel pad"><div className="eyebrow">Live tests run</div><div style={{ fontSize: "1.8rem", fontWeight: 700 }}>{tests.length}</div><p className="small muted">{tCount("pass")} pass · {tCount("fail")} fail · {tCount("inconclusive")} inconclusive</p></div>
        <div className="panel pad"><div className="eyebrow">Claims re-checked</div><div style={{ fontSize: "1.8rem", fontWeight: 700 }}>{ver.length}</div><p className="small muted">{by("confirmed").length} confirmed · {by("corrected").length} corrected · {by("unverified").length} unverified · {by("contradicted").length} contradicted</p></div>
        <div className="panel pad"><div className="eyebrow">Sources opened</div><div style={{ fontSize: "1.8rem", fontWeight: 700 }}>{srcCount}</div><p className="small muted">{official} official docs or policy pages</p></div>
      </div>

      <div className="panel pad stack">
        <h2>The pipeline</h2>
        <ol className="small" style={{ paddingLeft: 18, margin: 0 }}>
          <li style={{ marginTop: 6 }}><b>Check Composio first.</b> Code (not the model) looks the app up in Composio&apos;s toolkit directory. That tells us whether Composio already supports the app, which sign-in methods it accepts, and whether Composio provides the OAuth app. The agent cannot override this answer.</li>
          <li style={{ marginTop: 6 }}><b>Find how the app signs in.</b> OAuth (users click Allow), API key, username and password, or no public API. Each one leads to a different guide.</li>
          <li style={{ marginTop: 6 }}><b>Investigate.</b> An agent finds the provider&apos;s developer docs, review policies and community reports on wait times and rejections. It prefers official pages and records every page it opens.</li>
          <li style={{ marginTop: 6 }}><b>Try what can be tried without an account.</b> It calls the app&apos;s API with no credentials (a real API refuses with 401 and often names its login method). For OAuth apps it also requests the real authorize endpoint with a fake client ID (a live OAuth server answers with an OAuth error, a wrong URL returns 404), fetches OAuth/OIDC discovery metadata (endpoints, PKCE methods), and opens the developer console anonymously to see where a login is needed. That login wall is where the agent hands over to you.</li>
          <li style={{ marginTop: 6 }}><b>Write the guide.</b> The output is a structured guide: verdict, staged plan with an owner for every step, requirements, scopes that trigger review, blockers with exact error text, and drafts you can paste.</li>
          <li style={{ marginTop: 6 }}><b>Check.</b> Library guides: the agent re-checks 5–8 decision-relevant claims against primary sources and records corrections. Live guides: code (not the model) fills the test log with only the probes that actually ran, and downgrades any “confirmed” claim whose source the agent never opened.</li>
        </ol>
        <p className="small muted">The guide then follows one of five routes to Composio: ready on Composio, register your own OAuth app, users paste an API key, add the app to Composio yourself (custom toolkit or your own tools), or no direct connection (workarounds only).</p>
        <p className="small muted">What is deliberately <b>not</b> automated: signing in to provider consoles, accepting terms, paying, identity or business verification, and submitting for review. The agent prepares these steps and you do them.</p>
      </div>

      {audit && (
        <div className="panel">
          <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}>
            <h2>Independent audit: a second agent re-checked a sample</h2>
            <p className="small muted" style={{ marginTop: 4 }}>{audit.method} Audited {audit.auditedAt}: {audit.items.filter((i) => i.result === "holds").length} hold ·{" "}
              {audit.items.filter((i) => i.result === "needs_fix").length} needed a fix · {audit.items.filter((i) => i.result === "cannot_verify").length} could not be verified.</p>
          </div>
          <ul className="list">
            {audit.items.map((a, i) => (
              <li key={i}>
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
                  <span className="small"><Link href={`/guides/${a.slug}`}><b>{guides.find((g) => g.slug === a.slug)?.name ?? a.slug}</b></Link> · {a.claim}</span>
                  <span className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
                    {a.fixed && <span className="pill s-corrected">fixed in guide</span>}
                    <span className={`pill ${AUDIT_CLS[a.result]}`}>{a.result.replace("_", " ")}</span>
                  </span>
                </div>
                <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{a.finding} <a href={a.sourceUrl} target="_blank" rel="noreferrer" className="tiny">{a.sourceTitle} ↗</a></p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel">
        <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}>
          <h2>What checking changed: corrections</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Claims where the first answer (common belief, older docs, or the model&apos;s own prior) turned out wrong or out of date.</p>
        </div>
        <ul className="list">
          {[...by("corrected"), ...by("contradicted")].map((v, i) => (
            <li key={i}>
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
                <span><Link href={`/guides/${v.slug}`} className="small"><b>{v.app}</b></Link> · {v.claim}</span>
                <span className={`pill s-${v.status}`}>{v.status}</span>
              </div>
              <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{v.note}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="panel">
        <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Could not verify</h2></div>
        <ul className="list">
          {by("unverified").map((v, i) => (
            <li key={i} className="small"><Link href={`/guides/${v.slug}`}><b>{v.app}</b></Link> · {v.claim}. <span className="muted">{v.note}</span></li>
          ))}
        </ul>
      </div>

      <div className="panel table-scroll">
        <div className="pad" style={{ borderBottom: "1px solid var(--line)" }}><h2>Live test log</h2></div>
        <table className="cmp">
          <thead><tr><th>App</th><th>Test</th><th>Result</th><th></th></tr></thead>
          <tbody>
            {tests.map((t, i) => (
              <tr key={i}>
                <td className="small"><Link href={`/guides/${t.slug}`}>{t.app}</Link></td>
                <td className="small">{t.name}<div className="tiny mono muted" style={{ wordBreak: "break-all", maxWidth: 320 }}>{t.method.slice(0, 160)}</div></td>
                <td className="small" style={{ maxWidth: 380 }}>{t.result.slice(0, 260)}</td>
                <td><span className={`pill s-${t.status}`}>{t.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
