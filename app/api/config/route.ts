import { hasServerKey } from "@/lib/anthropic";
import { kv, kvEnabled } from "@/lib/kv";

export const dynamic = "force-dynamic";

/** What the browser needs to know before running the agent: is there a shared key, and which model does it use. */
export async function GET() {
  // Shared storage keeps runs and guides across server copies; report whether it answers.
  const storage = kvEnabled() ? ((await kv<string>(["PING"]).catch(() => null)) === "PONG" ? "redis" : "redis-unreachable") : "local";
  return Response.json(
    { sharedKey: hasServerKey(), sharedModel: process.env.OAUTH_RUNWAY_MODEL || "claude-opus-5-5", storage },
    { headers: { "cache-control": "no-store" } },
  );
}
