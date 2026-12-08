"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

/** Dark unless the visitor has picked light with the toggle. */
export const DEFAULT_THEME: Theme = "dark";

/** Inline script for <head>: applies the saved theme (default dark) before first paint, so there is no flash. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("runway:theme");if(t!=="light"&&t!=="dark"){t="dark"}document.documentElement.dataset.theme=t}catch(e){}})();`;

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const toggle = () => {
    document.documentElement.dataset.theme = next;
    localStorage.setItem("runway:theme", next);
    setTheme(next);
  };
  return (
    <button className="btn ghost icon-btn" onClick={toggle} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      {/* Render both until mounted so server and client HTML match. */}
      {theme === null ? <Sun size={17} aria-hidden style={{ opacity: 0 }} /> : theme === "dark" ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
    </button>
  );
}
