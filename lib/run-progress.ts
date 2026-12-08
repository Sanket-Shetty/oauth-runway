// Shared by the live-run page and the home page's "Research in progress" cards, so both show the same estimate.
export type Phase = "start" | "investigate" | "write" | "check" | "done";

export const PHASES: { id: Phase; title: string; desc: string }[] = [
  { id: "investigate", title: "Research", desc: "Docs, search, live endpoint tests" },
  { id: "write", title: "Write", desc: "Drafting the guide" },
  { id: "check", title: "Fact-check", desc: "Downgrade unopened claims" },
  { id: "done", title: "Publish", desc: "Shareable link" },
];
export const ORDER: Phase[] = ["start", "investigate", "write", "check", "done"];
export const EXPECTED_SECONDS = 90;

/** Rough progress estimate: each phase fills its band asymptotically, so the bar never stalls or overshoots. */
export function estimate(phase: Phase, phaseSecs: number, saved: boolean): number {
  if (saved) return 100;
  const ease = (span: number, tau: number) => span * (1 - Math.exp(-phaseSecs / tau));
  switch (phase) {
    case "start": return 2;
    case "investigate": return 4 + ease(50, 30);
    case "write": return 56 + ease(32, 25);
    case "check": return 92 + ease(5, 3);
    case "done": return 98;
  }
}

export function phaseTitle(phase: Phase): string {
  return PHASES.find((p) => p.id === phase)?.title ?? "Starting";
}

/** Runs this browser started, kept in localStorage so the home page can list them. */
export type MyRun = { id: string; query: string; startedAt: number };
const KEY = "runway:runs";

export function readRuns(): MyRun[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.id === "string" && typeof r.query === "string") : [];
  } catch {
    return [];
  }
}
export function rememberRun(run: MyRun) {
  const rest = readRuns().filter((r) => r.id !== run.id && r.query.toLowerCase() !== run.query.toLowerCase());
  localStorage.setItem(KEY, JSON.stringify([run, ...rest].slice(0, 12)));
  window.dispatchEvent(new Event("runway:runs"));
}
export function forgetRun(id: string) {
  localStorage.setItem(KEY, JSON.stringify(readRuns().filter((r) => r.id !== id)));
  window.dispatchEvent(new Event("runway:runs"));
}
