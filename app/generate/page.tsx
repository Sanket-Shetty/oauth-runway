import LiveGenerate from "@/components/LiveGenerate";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q || "").trim().slice(0, 200);
  if (!q) return <p>Enter an app on the <Link href="/">home page</Link>.</p>;
  return <LiveGenerate key={q} query={q} />;
}
