import { libraryGuide } from "@/lib/guides";
import { loadGenerated } from "@/lib/store";
import { guideToMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = libraryGuide(slug) ?? (await loadGenerated(slug));
  if (!g) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  return new Response(guideToMarkdown(g, `${url.origin}/guides/${g.slug}`), {
    headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${g.slug}-oauth-guide.md"` },
  });
}
