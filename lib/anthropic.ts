import Anthropic from "@anthropic-ai/sdk";

/**
 * Anthropic client. With `apiKey` (a visitor's own key) only that key is used, for that run.
 * Otherwise the deployment's ANTHROPIC_API_KEY; org-level keys that are not scoped to a workspace
 * must send the workspace ID on every request, so set ANTHROPIC_WORKSPACE_ID for that.
 */
export function anthropicClient(apiKey?: string) {
  if (apiKey) return new Anthropic({ apiKey, authToken: null, maxRetries: 2 });
  const ws = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
  return new Anthropic({ maxRetries: 4, ...(ws ? { defaultHeaders: { "anthropic-workspace-id": ws } } : {}) });
}

/** True when this deployment has its own key, so visitors can run the agent without one. */
export const hasServerKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
