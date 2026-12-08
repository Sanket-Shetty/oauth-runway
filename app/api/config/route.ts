import { hasServerKey } from "@/lib/anthropic";

export const dynamic = "force-dynamic";

/** What the browser needs to know before running the agent: is there a shared key, and which model does it use. */
export function GET() {
  return Response.json(
    { sharedKey: hasServerKey(), sharedModel: process.env.OAUTH_RUNWAY_MODEL || "claude-opus-5-5" },
    { headers: { "cache-control": "no-store" } },
  );
}
