/**
 * Storage for live-generated guides so they get a shareable URL.
 * - If UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (e.g. Vercel's
 *   Upstash integration), guides persist in Redis.
 * - Otherwise they are written to disk (.data/generated locally, /tmp on
 *   serverless, which is per-instance: on Vercel a guide link can then 404 on
 *   another instance, so connect Redis there).
 */
import fs from "node:fs";
import path from "node:path";
import { Guide } from "./schema";
import { kv, kvEnabled } from "./kv";

const DIR = process.env.VERCEL ? "/tmp/oauth-runway" : path.join(process.cwd(), ".data/generated");
const redis = kv;

export const storageMode = () => (kvEnabled() ? "redis" : "filesystem");

export async function saveGenerated(g: Guide): Promise<void> {
  const body = JSON.stringify(g);
  if (kvEnabled()) {
    try {
      await redis(["SET", `guide:${g.slug}`, body]);
      await redis(["ZADD", "guides:recent", Date.now(), g.slug]);
      return;
    } catch (e) {
      // Never lose a finished (paid-for) guide: keep it on this server copy at least.
      console.error("guide store:", e instanceof Error ? e.message : e);
    }
  }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${g.slug}.json`), body);
}

export async function loadGenerated(slug: string): Promise<Guide | null> {
  try {
    let raw: string | null = null;
    if (kvEnabled()) raw = await redis<string | null>(["GET", `guide:${slug}`]).catch(() => null);
    if (!raw) {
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
    if (kvEnabled()) slugs = await redis<string[]>(["ZREVRANGE", "guides:recent", 0, limit - 1]);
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
