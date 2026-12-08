// Checks lib/timeline.ts against duration strings taken from real guides.
// Run: npm run test:timeline
import { durationDays, planStages } from "../lib/timeline";

const near = (a: number, b: number) => Math.abs(a - b) < 0.05 * Math.max(1, b);
const cases: [string, number][] = [
  ["10 min", 0.25], // floor: nothing shorter than a quarter day
  ["4-8 hours", 0.75],
  ["1-3 days hands-on (must happen within 12 months of Development approval)", 2],
  ["3-5 business days typical; longer if more documents are requested", 5.6],
  ["about 2-6+ weeks wait (no official SLA)", 28],
  ["~1-4 weeks wait (community-reported; no official SLA)", 17.5],
  ["Up to 10 business days (preliminary) + up to 10 weeks (functional)", 84],
  ["Sensitive: up to 10 business days. Restricted: about 6 weeks (Google estimate).", 42],
  ["Hours to weeks per customer (their admin's process)", 10.625],
  ["Unpublished; plan for several weeks", 21],
  ["", 1],
  ["whenever the provider gets to it", 1],
];
let failed = 0;
for (const [text, want] of cases) {
  const got = durationDays(text).days;
  const ok = near(got, want);
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${got.toFixed(2).padStart(6)}d (want ${want})  ${JSON.stringify(text)}`);
}
const { planned } = planStages([
  { title: "a", owner: "you", duration: "1 day", isWait: false, steps: [] },
  { title: "b", owner: "provider", duration: "2 weeks", isWait: true, steps: [] },
  { title: "c", owner: "you", duration: "Ongoing. Re-review every 12 months.", isWait: false, steps: [] },
]);
const seqOk = planned[1].startDay === 1 && planned[2].startDay === 15 && planned[2].ongoing && planned[2].days === 1;
if (!seqOk) failed++;
console.log(`${seqOk ? "✓" : "✗"} stages run back to back; leading "Ongoing" is a 1-day marker`);
console.log(`\n${cases.length + 1 - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
