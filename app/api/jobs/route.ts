import { getJob, isAlive, readMeta, summary } from "@/lib/jobs";
import { loadGenerated } from "@/lib/store";
import { slugify } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Status of research runs, for the home page's "Research in progress" list.
 * GET /api/jobs?ids=a,b&q=a-query,b-query  (queries let a finished run be found by its saved guide
 * when this server no longer holds the run, e.g. after a restart).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const ids = (url.searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const qs = (url.searchParams.get("q") || "").split(",");
  const out = await Promise.all(
    ids.map(async (id, i) => {
      const job = getJob(id);
      if (job) return summary(job);
      // Another server copy runs it: read its progress from shared storage.
      let m;
      try {
        m = await readMeta(id);
      } catch {
        return null; // Redis didn't answer: leave this run's last known status as it is
      }
      if (m) {
        const s = summary(m);
        return m.status === "running" && !isAlive(m) ? { ...s, status: "error", error: "The run stopped responding. Start it again." } : s;
      }
      const q = decodeURIComponent(qs[i] || "");
      const saved = q ? await loadGenerated(slugify(q)).catch(() => null) : null;
      if (saved) return { id, query: q, status: "done", slug: saved.slug, name: saved.name };
      return { id, query: q, status: "unknown" };
    }),
  );
  return Response.json({ jobs: out.filter(Boolean), now: Date.now() }, { headers: { "cache-control": "no-store" } });
}
