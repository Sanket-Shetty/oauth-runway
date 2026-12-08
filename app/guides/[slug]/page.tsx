import { notFound } from "next/navigation";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { libraryGuide } from "@/lib/guides";
import { loadGenerated } from "@/lib/store";
import GuideView from "@/components/GuideView";
import BackButton from "@/components/BackButton";

export const dynamic = "force-dynamic";

async function find(slug: string) {
  return libraryGuide(slug) ?? (await loadGenerated(slug));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = await find((await params).slug);
  return g ? { title: `${g.name}: connection setup & approval guide · OAuth Runway`, description: g.verdict.headline } : { title: "Guide not found" };
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = await find(slug);
  if (!g) notFound();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <>
      <div className="page-back no-print"><BackButton /></div>
      <GuideView g={g} shareUrl={`${origin}/guides/${g.slug}`} mdUrl={`/guides/${g.slug}/md`} />
    </>
  );
}
