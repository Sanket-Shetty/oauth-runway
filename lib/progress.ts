/**
 * Browser-only progress tracking. Checked steps live in localStorage per guide version,
 * plus a small index so the home page can show every integration in progress.
 * A share link encodes the checked steps as a base-36 bitmask (?progress=...).
 */

export type IndexEntry = {
  slug: string;
  name: string;
  done: number;
  total: number;
  stage: string;
  stageNo: number;
  stages: number;
  status: string;
  updatedAt: string;
};

const INDEX_KEY = "runway:index";

export const progressKey = (slug: string, generatedAt: string) => `runway:${slug}:${generatedAt}`;

export function encodeProgress(ids: string[], done: Record<string, boolean>): string {
  let n = BigInt(0);
  ids.forEach((id, i) => {
    if (done[id]) n |= BigInt(1) << BigInt(i);
  });
  return n.toString(36);
}

export function decodeProgress(ids: string[], s: string): Record<string, boolean> | null {
  if (!/^[0-9a-z]{1,40}$/.test(s)) return null;
  let n = BigInt(0);
  for (const ch of s) n = n * BigInt(36) + BigInt(parseInt(ch, 36));
  const out: Record<string, boolean> = {};
  ids.forEach((id, i) => {
    if ((n >> BigInt(i)) & BigInt(1)) out[id] = true;
  });
  return out;
}

export function readIndex(): IndexEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(INDEX_KEY) || "{}") as Record<string, IndexEntry>;
    return Object.values(raw).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function writeIndex(e: IndexEntry) {
  try {
    const raw = JSON.parse(localStorage.getItem(INDEX_KEY) || "{}") as Record<string, IndexEntry>;
    if (e.done === 0) delete raw[e.slug];
    else raw[e.slug] = e;
    localStorage.setItem(INDEX_KEY, JSON.stringify(raw));
  } catch {
    /* storage unavailable */
  }
}

export function removeFromIndex(slug: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(INDEX_KEY) || "{}") as Record<string, IndexEntry>;
    delete raw[slug];
    localStorage.setItem(INDEX_KEY, JSON.stringify(raw));
  } catch {
    /* storage unavailable */
  }
}
