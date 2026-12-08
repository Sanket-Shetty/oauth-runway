// Run credential-free live probes for every library guide and store the
// results in evidence.tests. Usage: npx tsx scripts/probe-library.ts [slug...]
import fs from "node:fs";
import path from "node:path";
import { Guide } from "../lib/schema";
import { probeAuthorize, probeDiscovery, probePage } from "../lib/probes";

const dir = path.join(process.cwd(), "data/guides");
const only = process.argv.slice(2);
const PROBE_NAMES = ["Authorize endpoint responds", "OAuth discovery metadata", "Developer console reachable", "Primary docs reachable"];

for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const g = Guide.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  if (only.length && !only.includes(g.slug)) continue;
  const tests = [];
  const origins = new Set<string>();
  for (const u of [g.config.authorizeUrl, g.config.tokenUrl]) if (u) { try { origins.add(new URL(u).origin); } catch {} }
  if (g.config.authorizeUrl) tests.push(await probeAuthorize(g.config.authorizeUrl, g.scopes[0]?.scope));
  tests.push(await probeDiscovery([...origins]));
  if (g.config.consoleUrl) tests.push(await probePage(g.config.consoleUrl, "Developer console"));
  if (g.config.docsUrl) tests.push(await probePage(g.config.docsUrl, "Primary docs"));
  const kept = g.evidence.tests.filter((t) => !PROBE_NAMES.some((n) => t.name.startsWith(n)) && !t.name.endsWith("reachable"));
  g.evidence.tests = [...tests, ...kept];
  fs.writeFileSync(path.join(dir, f), JSON.stringify(g, null, 2) + "\n");
  console.log(`\n${g.slug}`);
  for (const t of tests) console.log(`  [${t.status}] ${t.name}: ${t.result.slice(0, 200)}`);
}
