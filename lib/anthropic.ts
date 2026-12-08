import Anthropic from "@anthropic-ai/sdk";

/**
 * Anthropic client. Org-level API keys that are not scoped to a workspace must
 * send the workspace ID on every request; set ANTHROPIC_WORKSPACE_ID for that.
 */
export function anthropicClient() {
  const ws = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
  return new Anthropic({ maxRetries: 4, ...(ws ? { defaultHeaders: { "anthropic-workspace-id": ws } } : {}) });
}
