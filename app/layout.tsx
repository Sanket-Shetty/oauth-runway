import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { Outfit } from "next/font/google";
import Script from "next/script";
import { PlaneTakeoff } from "lucide-react";
import ThemeToggle, { DEFAULT_THEME, THEME_SCRIPT } from "@/components/ThemeToggle";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

export const metadata: Metadata = {
  title: "OAuth Runway: connect apps Composio doesn’t support yet",
  description: "An agent that researches apps Composio does not support yet and writes the steps to add them yourself: how users sign in, what to register, and how long approval takes. Also covers apps Composio already supports, API-key apps and apps with no API.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the theme script sets data-theme before React loads, and browser
    // extensions often add attributes to <html>/<body>; neither is a real mismatch.
    <html lang="en" className={outfit.variable} data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* Runs before hydration, so the saved theme applies before first paint (no light/dark flash). */}
        <Script id="theme-init" strategy="beforeInteractive">{THEME_SCRIPT}</Script>
        <header className="topbar">
          <div className="wrap">
            <Link href="/" className="brand">
              <span className="brand-mark" aria-hidden><PlaneTakeoff size={16} strokeWidth={2.4} /></span>
              OAuth Runway
            </Link>
            <nav className="nav">
              <Link href="/#library">Library</Link>
              <Link href="/#how">How it works</Link>
              <Link href="/#catalog">All 100 apps</Link>
              <Link href="/method">Method</Link>
              <a href="https://github.com/Sanket-Shetty/oauth-runway" target="_blank" rel="noreferrer">GitHub</a>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main><div className="wrap">{children}</div></main>
        <footer>
          <div className="wrap row" style={{ justifyContent: "space-between" }}>
            <span>Provider policies change: check each guide&apos;s date and Evidence tab. Not affiliated with any provider.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
