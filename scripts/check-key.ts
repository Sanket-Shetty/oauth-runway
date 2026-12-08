// Quick check that ANTHROPIC_API_KEY works and the account has credits. Usage: npm run check-key
import Anthropic from "@anthropic-ai/sdk";
import { anthropicClient } from "../lib/anthropic";

async function main() {
  const client = anthropicClient();
  try {
    const r = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 16, messages: [{ role: "user", content: "Reply with: ok" }] });
    console.log(`OK: key works and the account has credits (stop_reason: ${r.stop_reason}).`);
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.log(`API error ${e.status}: ${e.message.slice(0, 160)}`);
    else console.log("Error:", (e as Error).message);
    process.exitCode = 1;
  }
}
main();
