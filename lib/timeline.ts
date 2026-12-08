// Turns a guide's free-text stage durations ("10-15 min", "3-5 business days",
// "Up to 10 business days + up to 10 weeks", "Hours to weeks per customer") into
// calendar days, so stages can be drawn as bars on a timeline.
//
// Rules, in order:
//  - Parenthetical asides are ignored: "1-3 days hands-on (within 12 months of ...)" is 1-3 days.
//  - "Ongoing" upkeep (no number, or a leading "Ongoing.") is a 1-day marker; see planStages.
//  - Every "N unit" or "N-M unit" phrase is read; a range counts as its midpoint, "up to N" as N.
//  - Phrases joined by "+" are added together; otherwise the longest one wins (the cautious reading
//    of "Sensitive: up to 10 business days. Restricted: about 6 weeks").
//  - Vague phrases ("hours to days", "several weeks", "Weeks") get a typical value.
//  - Hands-on minutes and hours are counted in 8-hour workdays; business days are x1.4 calendar days.
//  - Anything unreadable is 1 day. Nothing is shorter than a quarter day.

const UNIT_DAYS: [RegExp, number][] = [
  [/^(m|min|mins|minute|minutes)$/, 1 / 480],
  [/^(h|hr|hrs|hour|hours)$/, 1 / 8],
  [/^business days?$/, 1.4],
  [/^(d|day|days)$/, 1],
  [/^(w|wk|wks|week|weeks)$/, 7],
  [/^(month|months)$/, 30],
  [/^(year|years)$/, 365],
];

const VAGUE_DAYS: Record<string, number> = { minutes: 1 / 48, hours: 0.25, days: 3, weeks: 21, months: 60 };

function unitDays(u: string): number | null {
  const unit = u.toLowerCase().replace(/\s+/g, " ").trim();
  for (const [re, d] of UNIT_DAYS) if (re.test(unit)) return d;
  return null;
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const PHRASE = new RegExp(
  String.raw`(up to\s+)?${NUM}(?:\s*(?:-|–|to)\s*${NUM})?\+?\s*(business days?|minutes?|mins?|min|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|years?)\b`,
  "gi",
);

export type ParsedDuration = { days: number; ongoing: boolean };

export function durationDays(text: string): ParsedDuration {
  const raw = (text || "").trim();
  const clean = raw.replace(/\([^)]*\)/g, " ");
  const ongoing = /\bongoing\b|\bevery\b|\brecurring\b/i.test(clean);

  // Split on "+" (or " plus ") so independent waits add up; read each part separately.
  const parts = clean.split(/\s\+\s|\splus\s/i);
  const partDays: number[] = [];
  for (const part of parts) {
    let best = 0;
    for (const m of part.matchAll(PHRASE)) {
      const per = unitDays(m[4]);
      if (per === null) continue;
      const a = parseFloat(m[2]);
      const b = m[3] ? parseFloat(m[3]) : null;
      const n = m[1] ? a : b !== null ? (a + b) / 2 : a;
      best = Math.max(best, n * per);
    }
    if (best === 0) {
      // Vague: "hours to days", "days to weeks", "several weeks", "Weeks".
      const words = [...part.toLowerCase().matchAll(/\b(minutes|hours|days|weeks|months)\b/g)].map((w) => VAGUE_DAYS[w[1]]);
      if (words.length) best = words.length > 1 ? (Math.min(...words) + Math.max(...words)) / 2 : words[0];
    }
    if (best > 0) partDays.push(best);
  }

  if (partDays.length === 0) return { days: 1, ongoing };
  const joined = parts.length > 1 ? partDays.reduce((a, b) => a + b, 0) : Math.max(...partDays);
  return { days: Math.max(0.25, joined), ongoing };
}

export type TimelineStage = { title: string; owner: string; duration: string; isWait: boolean; steps: unknown[] };

export type PlannedStage = { index: number; startDay: number; days: number; ongoing: boolean };

/** Lays stages end to end. "Ongoing" stages (monitoring, re-review) become 1-day markers at the end. */
export function planStages(stages: TimelineStage[]): { planned: PlannedStage[]; totalDays: number } {
  let cursor = 0;
  const planned: PlannedStage[] = stages.map((s, index) => {
    const { days, ongoing } = durationDays(s.duration);
    // "Ongoing" alone, or leading ("Ongoing. Re-review every 12 months"), is upkeep after launch, not a wait.
    const clean = s.duration.replace(/\([^)]*\)/g, "");
    const pureOngoing = ongoing && (!/\d/.test(clean) || /^\s*(ongoing|recurring)\b/i.test(clean));
    const d = pureOngoing ? 1 : days;
    const p = { index, startDay: cursor, days: d, ongoing: pureOngoing };
    cursor += d;
    return p;
  });
  return { planned, totalDays: cursor };
}
