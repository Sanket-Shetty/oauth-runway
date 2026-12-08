// The visitor's own Anthropic key and model choice, kept in this browser only.
// The key lives in sessionStorage (gone when the tab closes) unless "Remember on this device" is on.
import { EFFORTS, KEY_HEADER, type Effort } from "./models";

const KEY = "runway:anthropic-key";
const MODEL = "runway:model";
const EFFORT = "runway:effort";
const EVT = "runway:settings";

export type AgentSettings = { apiKey: string; remember: boolean; model: string; effort: Effort };

export function readSettings(): AgentSettings {
  const session = sessionStorage.getItem(KEY);
  const local = localStorage.getItem(KEY);
  const effort = localStorage.getItem(EFFORT) as Effort;
  return {
    apiKey: session || local || "",
    remember: !session && !!local,
    model: localStorage.getItem(MODEL) || "claude-haiku-5-5",
    effort: EFFORTS.includes(effort) ? effort : "low",
  };
}

export function writeSettings(s: AgentSettings) {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
  if (s.apiKey.trim()) (s.remember ? localStorage : sessionStorage).setItem(KEY, s.apiKey.trim());
  localStorage.setItem(MODEL, s.model);
  localStorage.setItem(EFFORT, s.effort);
  window.dispatchEvent(new Event(EVT));
}

export function onSettingsChange(fn: () => void) {
  window.addEventListener(EVT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVT, fn);
    window.removeEventListener("storage", fn);
  };
}

/** Request headers and body fields for /api/generate. Without a key, the deployment's own key is used. */
export function runRequest(): { headers: Record<string, string>; body: { model?: string; effort?: Effort }; own: boolean; model: string } {
  const s = readSettings();
  if (!s.apiKey) return { headers: {}, body: {}, own: false, model: s.model };
  return { headers: { [KEY_HEADER]: s.apiKey }, body: { model: s.model, effort: s.effort }, own: true, model: s.model };
}

export const maskKey = (k: string) => (k.length > 14 ? `${k.slice(0, 10)}…${k.slice(-4)}` : "set");
