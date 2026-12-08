/**
 * Models a visitor can pick when they run the agent with their own Anthropic API key.
 * Prices are $ per million tokens (input, output) for prompts up to 100K tokens; used for the live
 * cost meter and the per-run cap. "cap" is the default per-run spending limit for that model.
 */
export type Effort = "low" | "medium" | "high";
export const EFFORTS: Effort[] = ["low", "medium", "high"];

export type ModelChoice = { id: string; label: string; price: [number, number]; cap: number; perGuide: string; note: string };

export const MODEL_CHOICES: ModelChoice[] = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", price: [0.1, 0.5], cap: 0.25, perGuide: "≈ $0.05", note: "Cheapest and fastest. Good for well-documented apps." },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", price: [2, 10], cap: 1, perGuide: "≈ $0.40–0.80", note: "Balanced. Reads more pages per app." },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", price: [4, 20], cap: 2, perGuide: "≈ $0.80–1.50", note: "Most thorough research for obscure apps." },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2", price: [8, 40], cap: 4, perGuide: "≈ $1.50–3", note: "Anthropic’s most capable model. Highest cost." },
];

export const MODEL_ID = /^claude-[a-z0-9.-]{2,60}$/;

export type ModelProfile = {
  id: string;
  /** Haiku has no server-side refusal fallback (the param returns 400) and uses the basic web tool versions. */
  small: boolean;
  newWebTools: boolean;
  fallbacks: boolean;
  price: [number, number];
  cap: number;
};

export function modelProfile(id: string): ModelProfile {
  const known = MODEL_CHOICES.find((m) => m.id === id);
  const small = /haiku/.test(id);
  // Dynamic-filtering web tools: Fable/Mythos, Opus 4.6+, Sonnet 4.6+ (per Anthropic's tool docs).
  const newWebTools = /fable|mythos|opus-(5|4-[678])|sonnet-(5|4-6)/.test(id);
  const fallbacks = /fable|mythos|opus-5|sonnet-5/.test(id);
  return {
    id, small, newWebTools, fallbacks,
    price: known?.price ?? (small ? [0.1, 0.5] : /fable|mythos/.test(id) ? [10, 50] : /sonnet/.test(id) ? [3, 15] : [5, 25]),
    cap: known?.cap ?? 1,
  };
}

/** Header the browser sends a visitor's own key in. It is used for that run only, never stored or logged. */
export const KEY_HEADER = "x-anthropic-key";
export const looksLikeKey = (k: string) => /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(k.trim());
