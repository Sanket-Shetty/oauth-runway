// Validate every guide in data/guides against the schema and check that
// every sourceId points at a real source. Usage: npx tsx scripts/validate.ts [file...]
import fs from "node:fs";
import path from "node:path";
import { Guide } from "../lib/schema";

const dir = path.join(process.cwd(), "data/guides");
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
let bad = 0;
for (const f of files) {
  const raw = JSON.parse(fs.readFileSync(f, "utf8"));
  const r = Guide.safeParse(raw);
  if (!r.success) {
    bad++;
    console.log(`✗ ${path.basename(f)}`);
    for (const i of r.error.issues.slice(0, 15)) console.log(`   ${i.path.join(".")}: ${i.message}`);
    continue;
  }
  const g = r.data;
  const ids = new Set(g.evidence.sources.map((s) => s.id));
  const refs = [
    ...g.stages.flatMap((s) => s.steps.flatMap((st) => st.sourceIds)),
    ...g.requirements.flatMap((x) => x.sourceIds),
    ...g.blockers.flatMap((x) => x.sourceIds),
    ...g.nuances.flatMap((x) => x.sourceIds),
    ...g.evidence.verification.flatMap((x) => x.sourceIds),
  ];
  const dangling = [...new Set(refs.filter((id) => !ids.has(id)))];
  const unsourced = g.stages.flatMap((s) => s.steps).filter((s) => s.sourceIds.length === 0).length;
  if (dangling.length) { bad++; console.log(`✗ ${g.slug}: dangling sourceIds ${dangling.join(", ")}`); continue; }
  console.log(`✓ ${g.slug}: ${g.stages.length} stages, ${g.evidence.sources.length} sources, ${g.evidence.tests.length} tests, ${g.evidence.verification.length} verified claims, ${unsourced} unsourced steps`);
}
process.exit(bad ? 1 : 0);
