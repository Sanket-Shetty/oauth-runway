/**
 * Minimal Upstash Redis REST client (also what Vercel's Upstash / KV integration provides).
 * Shared storage is what lets a serverless deployment keep runs and guides across instances:
 * each request may land on a different server copy with its own memory and /tmp.
 */
const url = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

export const kvEnabled = () => /^https?:\/\//.test(url()) && Boolean(token());

export type Cmd = (string | number)[];

export async function kv<T = unknown>(cmd: Cmd): Promise<T> {
  const res = await fetch(url(), {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return (await res.json()).result as T;
}

/** Several commands in one round trip, run in order. */
export async function kvPipeline(cmds: Cmd[]): Promise<unknown[]> {
  if (cmds.length === 0) return [];
  const res = await fetch(`${url()}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: JSON.stringify(cmds),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return ((await res.json()) as { result: unknown }[]).map((r) => r.result);
}
