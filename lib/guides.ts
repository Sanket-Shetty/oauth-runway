import fs from "node:fs";
import path from "node:path";
import { Guide } from "./schema";

const DIR = path.join(process.cwd(), "data/guides");

let cache: Guide[] | null = null;

/** Curated library guides shipped in the repo (data/guides/*.json). */
export function libraryGuides(): Guide[] {
  if (cache && process.env.NODE_ENV === "production") return cache;
  const out: Guide[] = [];
  if (!fs.existsSync(DIR)) return out;
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
    const parsed = Guide.safeParse(JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")));
    if (parsed.success) out.push(parsed.data);
    else console.warn(`Skipping invalid guide ${f}`);
  }
  const order = { easy: 0, moderate: 1, hard: 2, gated: 3 } as const;
  out.sort((a, b) => order[a.verdict.difficulty] - order[b.verdict.difficulty] || a.name.localeCompare(b.name));
  cache = out;
  return out;
}

export function libraryGuide(slug: string): Guide | undefined {
  return libraryGuides().find((g) => g.slug === slug);
}
