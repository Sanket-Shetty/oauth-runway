import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "OAuth Runway: how long until your users can connect?",
  description: "Guides for creating a provider OAuth app and getting it approved, for developers building AI agents. Look up an app, or have an agent investigate one live.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <header className="topbar">
          <div className="wrap">
            <Link href="/" className="brand">
              <span className="brand-mark" aria-hidden>
                <svg width="16" height="16" viewBox="0 0 16 16"><rect x="1" y="7" width="4" height="2" rx="1" fill="#fff" /><rect x="6" y="7" width="4" height="2" rx="1" fill="#fff" opacity=".7" /><rect x="11" y="7" width="4" height="2" rx="1" fill="#fbbf24" /></svg>
              </span>
              OAuth Runway
            </Link>
            <nav className="nav">
              <Link href="/#library">Library</Link>
              <Link href="/#catalog">All 100 apps</Link>
              <Link href="/method">How guides are made</Link>
              <a href="https://github.com/Sanket-Shetty/oauth-runway" target="_blank" rel="noreferrer">Source</a>
            </nav>
          </div>
        </header>
        <main><div className="wrap">{children}</div></main>
        <footer>
          <div className="wrap">
            Guides are researched by agents and checked against provider docs and live requests. Provider policies change, so check
            each guide&apos;s Evidence tab for dates and open questions. Not affiliated with any provider.
          </div>
        </footer>
      </body>
    </html>
  );
}
