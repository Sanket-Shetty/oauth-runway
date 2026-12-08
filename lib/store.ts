/**
 * Storage for live-generated guides so they get a shareable URL.
 * - If UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (e.g. Vercel's
 *   Upstash integration), guides persist in Redis.
 * - Otherwise they are written to disk (.data/generated locally, /tmp on
 *   serverless — which is per-instance and not durable; fine for a demo).
 */
import fs from "node:fs";
import path from "node:path";
import { Guide } from "./schema";

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const DIR = process.env.VERCEL ? "/tmp/oauth-runway" : path.join(process.cwd(), ".data/generated");

async function redis(cmd: (string | number)[]) {
  const res = await fetch(URL_!, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return (await res.json()).result;
}

export const storageMode = URL_ && TOKEN ? "redis" : "filesystem";

export async function saveGenerated(g: Guide): Promise<void> {
  const body = JSON.stringify(g);
  if (URL_ && TOKEN) {
    await redis(["SET", `guide:${g.slug}`, body]);
    await redis(["ZADD", "guides:recent", Date.now(), g.slug]);
    return;
  }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${g.slug}.json`), body);
}

export async function loadGenerated(slug: string): Promise<Guide | null> {
  try {
    let raw: string | null = null;
    if (URL_ && TOKEN) raw = await redis(["GET", `guide:${slug}`]);
    else {
      const f = path.join(DIR, `${slug.replace(/[^a-z0-9-]/g, "")}.json`);
      if (fs.existsSync(f)) raw = fs.readFileSync(f, "utf8");
    }
    if (!raw) return null;
    const p = Guide.safeParse(JSON.parse(raw));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

export async function recentGenerated(limit = 12): Promise<{ slug: string; name: string; difficulty: string }[]> {
  try {
    let slugs: string[] = [];
    if (URL_ && TOKEN) slugs = await redis(["ZREVRANGE", "guides:recent", 0, limit - 1]);
    else if (fs.existsSync(DIR)) {
      slugs = fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))
        .map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t).slice(0, limit).map((x) => x.f.replace(/\.json$/, ""));
    }
    const out = [];
    for (const s of slugs) {
      const g = await loadGenerated(s);
      if (g) out.push({ slug: g.slug, name: g.name, difficulty: g.verdict.difficulty });
    }
    return out;
  } catch {
    return [];
  }
}

/** Keep the raw drafts of a failed write locally (never in Redis) so the failure can be debugged. */
export async function saveFailedDraft(query: string, drafts: string[]): Promise<void> {
  try {
    const dir = process.env.VERCEL ? "/tmp/oauth-runway-failed" : path.join(process.cwd(), ".data/failed");
    fs.mkdirSync(dir, { recursive: true });
    const name = `${query.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${Date.now()}.txt`;
    fs.writeFileSync(path.join(dir, name), drafts.map((d, i) => `===== draft ${i + 1} =====\n${d}`).join("\n\n"));
  } catch {
    /* best effort */
  }
}
