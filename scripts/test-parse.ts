/**
 * Offline robustness test for the guide parser (no API calls).
 * Takes every stored guide and corrupts it the ways models actually fail, then checks
 * that parseGuide still returns a valid guide with the same stages.
 *   npm run test:parse
 */
import fs from "node:fs";
import path from "node:path";
import { parseGuide } from "../lib/guide-parse";

const files = [
  ...fs.readdirSync("data/guides").map((f) => path.join("data/guides", f)),
  ...(fs.existsSync(".data/generated") ? fs.readdirSync(".data/generated").map((f) => path.join(".data/generated", f)) : []),
].filter((f) => f.endsWith(".json"));

type Corruption = [string, (json: string, obj: any) => string];

const corruptions: Corruption[] = [
  ["valid", (j) => j],
  ["unescaped quotes in a string (the Airtable failure)", (j, o) => {
    o.summary = o.summary + ' Look for the "Create app" button.';
    return JSON.stringify(o, null, 1).replace('\\"Create app\\"', '"Create app"');
  }],
  ["wrapped in prose and code fences", (j) => "Here is the guide:\n```json\n" + j + "\n```\nLet me know if you need changes."],
  ["trailing commas", (j) => {
    // A comma after the last item of a few arrays and objects, as models write it.
    let out = j.slice(0, -1) + ",}";
    out = out.replace(/"\](,"requirements")/, '",]$1').replace(/(\})\](,"scopes")/, "$1,]$2").replace(/"(\},"composio")/, '",$1');
    return out;
  }],
  ["truncated at 85%", (j) => j.slice(0, Math.floor(j.length * 0.85))],
  ["enum casing and synonyms", (j, o) => {
    o.verdict.difficulty = o.verdict.difficulty === "moderate" ? "Medium" : o.verdict.difficulty.toUpperCase();
    o.verdict.approval = "Required";
    o.stages[0].owner = "Developer";
    o.stages.forEach((s: any) => s.steps.forEach((st: any) => { if (st.owner === "you_with_agent") st.owner = "you + agent"; }));
    o.scopes.forEach((s: any) => { if (s.tier === "basic") s.tier = "Standard"; });
    o.evidence.confidence = "Moderate";
    o.config.pkce = "Yes";
    return JSON.stringify(o);
  }],
  ["missing and mistyped fields", (j, o) => {
    delete o.nuances; delete o.drafts; delete o.config.redirectUri;
    o.handoff.agentCanDo = o.handoff.agentCanDo.join(", ");
    o.stages[0].steps[0].sourceIds = "s1";
    o.scopes.forEach((s: any) => { s.triggersReview = s.triggersReview ? "yes" : "no"; });
    o.verdict.cost = null;
    return JSON.stringify(o);
  }],
  ["everything at once", (j, o) => {
    o.verdict.difficulty = "MEDIUM"; delete o.nuances;
    o.summary += ' Click "Save".';
    const s = JSON.stringify(o).replace('\\"Save\\"', '"Save"');
    return "```json\n" + s.slice(0, Math.floor(s.length * 0.9));
  }],
];

let pass = 0, fail = 0;
for (const f of files) {
  const original = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const [label, corrupt] of corruptions) {
    const text = corrupt(JSON.stringify(original), structuredClone(original));
    const r = parseGuide(text, { name: original.name, website: original.website });
    const truncated = /truncated|at once/.test(label);
    const ok = r.ok && (truncated ? r.guide.stages.length > 0 : r.guide.stages.length === original.stages.length);
    if (ok) pass++;
    else {
      fail++;
      console.log(`✗ ${path.basename(f)} · ${label}: ${r.ok ? `stages ${r.guide.stages.length} vs ${original.stages.length}` : r.issues.split("\n")[0]}`);
    }
  }
}
// Garbage must fail cleanly, not throw.
for (const junk of ["", "Sorry, I can't help with that.", "{", "[1,2,3]", '{"name": "X"}']) {
  const r = parseGuide(junk, { name: "X", website: "x.com" });
  if (!r.ok) pass++;
  else { fail++; console.log(`✗ junk input accepted: ${JSON.stringify(junk)}`); }
}
console.log(`\n${pass} passed, ${fail} failed (${files.length} guides × ${corruptions.length} corruptions + 5 junk inputs)`);
process.exit(fail ? 1 : 0);
