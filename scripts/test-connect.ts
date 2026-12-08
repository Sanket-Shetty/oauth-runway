// Offline checks for how an app is matched to Composio and which route its guide follows.
// Run: npm run test:connect
import { decideRoute, toolkitSlugCandidates } from "../lib/composio";
import { parseGuide } from "../lib/guide-parse";

let failed = 0;
const check = (label: string, ok: boolean, got?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}${ok ? "" : `  (got ${JSON.stringify(got)})`}`);
};

const slugs = (s: string) => toolkitSlugCandidates(s);
check("X (Twitter) → tries twitter", slugs("X (Twitter)").includes("twitter"), slugs("X (Twitter)"));
check("Microsoft Outlook → tries outlook", slugs("Microsoft Outlook (Microsoft Graph)").includes("outlook"), slugs("Microsoft Outlook (Microsoft Graph)"));
check("google sheets → googlesheets first", slugs("Google Sheets")[0] === "googlesheets", slugs("Google Sheets"));
check("website → slug", slugs("https://www.airtable.com/pricing")[0] === "airtable", slugs("https://www.airtable.com/pricing"));
check("short generic words are not tried alone", !slugs("Zoho Mail").includes("mail"), slugs("Zoho Mail"));

const listed = (auth: string[], managedOAuth: boolean | null) => ({ status: "listed" as const, auth, managedOAuth });
const missing = { status: "not_listed" as const, auth: [], managedOAuth: null };
const offline = { status: "unknown" as const, auth: [], managedOAuth: null };
const cases: [string, ReturnType<typeof decideRoute>, ReturnType<typeof decideRoute>][] = [
  ["Gmail: listed, managed OAuth", decideRoute("oauth2", listed(["OAUTH2"], true)), "managed_oauth"],
  ["X: listed, OAuth only, not managed", decideRoute("oauth2", listed(["OAUTH2"], false)), "own_oauth_app"],
  ["Tally: listed, API key + OAuth, not managed, key app", decideRoute("api_key", listed(["API_KEY", "OAUTH2"], false)), "user_api_key"],
  ["Pipedrive: listed, OAuth + key, not managed, OAuth app", decideRoute("oauth2", listed(["OAUTH2", "API_KEY"], false)), "own_oauth_app"],
  ["Key-only toolkit", decideRoute("unknown", listed(["API_KEY"], null)), "user_api_key"],
  ["Not on Composio, has an API", decideRoute("api_key", missing), "custom_toolkit"],
  ["Not on Composio, OAuth", decideRoute("oauth2", missing), "custom_toolkit"],
  ["Not on Composio, no API", decideRoute("no_api", missing), "no_api_workaround"],
  ["Listed beats a model that says no API", decideRoute("no_api", listed(["API_KEY"], null)), "user_api_key"],
  ["Directory down, API key app", decideRoute("api_key", offline), "user_api_key"],
  ["Directory down, model picked a route", decideRoute("oauth2", offline, "managed_oauth"), "managed_oauth"],
];
for (const [label, got, want] of cases) check(`${label} → ${want}`, got === want, got);

// The parser fills and repairs the new fields.
const base = JSON.parse(JSON.stringify({ name: "Tally", website: "tally.so", summary: "s", verdict: { headline: "h" }, stages: [{ title: "Create key", owner: "you", duration: "5 min", isWait: false, summary: "s", steps: [{ text: "Open settings", owner: "you" }], doneWhen: "d" }] }));
const r1 = parseGuide(JSON.stringify({ ...base, access: { authType: "API Key", mcpServer: null, plain: "Paste a key." }, composio: { managedAuth: "no", note: "", route: "api key" } }), { name: "Tally", website: "tally.so" });
check("parser maps 'API Key' → api_key", r1.ok && r1.guide.access.authType === "api_key", r1.ok ? r1.guide.access : r1.issues);
check("parser maps route 'api key' → user_api_key", r1.ok && r1.guide.composio.route === "user_api_key", r1.ok ? r1.guide.composio : null);
const r2 = parseGuide(JSON.stringify(base), { name: "Tally", website: "tally.so" });
check("missing access block → unknown, not a failure", r2.ok && r2.guide.access.authType === "unknown" && r2.guide.composio.route === "unknown", r2.ok ? r2.guide.access : r2.issues);

console.log(`\n${failed ? `${failed} failed` : "all passed"}`);
process.exit(failed ? 1 : 0);
