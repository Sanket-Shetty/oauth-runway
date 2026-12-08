import { COVERAGE, COVERAGE_MAIN } from "@/lib/connect";

const DOT: Record<string, string> = { easy: "var(--easy)", moderate: "var(--moderate)", hard: "var(--hard)", gated: "var(--gated)" };

/** What the live agent is for, in plain words. Used on the home and method pages. */
export default function CoverageSection({ id, compact }: { id?: string; compact?: boolean }) {
  return (
    <section id={id} className="coverage" aria-labelledby="coverage-h">
      <h2 id="coverage-h">Built for apps Composio doesn&apos;t support yet</h2>
      {!compact && (
        <p className="small muted" style={{ marginTop: 4 }}>
          Type any app. If Composio doesn&apos;t support it, the agent works out how to add it yourself. If Composio does, you get the quick path.
        </p>
      )}
      <div className="coverage-main">
        <div>
          <span className="pill o-agent">Main use</span>
          <b className="cm-title">{COVERAGE_MAIN.title}</b>
          <p>{COVERAGE_MAIN.text}</p>
        </div>
        <div>
          <div className="eyebrow">What you get</div>
          <ul className="cm-gets">
            {COVERAGE_MAIN.gets.map((g) => <li key={g}>{g}</li>)}
          </ul>
        </div>
      </div>
      <div className="eyebrow coverage-also">Also covered</div>
      <div className="coverage-grid three">
        {COVERAGE.map((c) => (
          <div key={c.title} className="coverage-card">
            <b><i className="dot" style={{ background: DOT[c.tone] }} aria-hidden />{c.title}</b>
            <p>{c.text}</p>
          </div>
        ))}
      </div>
      <p className="tiny muted coverage-note">
        Less-known apps have less public information, so their guides are less certain. Every guide says how sure it is in its Evidence tab.
      </p>
    </section>
  );
}
