# Research brief for library guides (used by curated research agents)

Context: Developers building AI agents (often on Composio) want their users to connect a third-party app via OAuth.
Before launch they may need to create a *provider OAuth app* (client id/secret registered with the provider), configure
redirect URIs and scopes, and sometimes pass provider review/verification. Composio offers "managed auth" (a shared
Composio-owned OAuth app) for ~139 toolkits; ~558 OAuth toolkits require the developer to bring their own app. Even when
managed auth exists, developers move to their own app for: their brand on the consent screen, dedicated rate limits,
scopes outside Composio's default set, faster polling triggers, custom/regional instances
(source: https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app). With their own app, the developer
creates an auth config in the Composio dashboard and registers the redirect URI the dashboard shows in the provider
console (Composio docs do not print a literal URI; treat any literal callback URL as "verify in your dashboard").

Today's date: 2026-12-08. Provider policies change: prefer the provider's current official docs and policy pages;
note anything that recently changed or is announced to change.

## Your job
Produce ONE guide JSON file at data/guides/<slug>.json that validates against lib/schema.ts (zod). Read lib/schema.ts
first — every field is required (use null / [] where nothing applies). Validate with:
  npx tsx scripts/validate.ts data/guides/<slug>.json
and fix until it prints ✓.

Field guidance:
- origin: "library". generatedAt: "2026-12-08".
- summary/verdict: the honest bottom line. Distinguish (a) time to first test connection with your own account,
  (b) time until arbitrary external users can connect in production, including provider review wait,
  (c) hands-on effort excluding waiting, (d) any money required. Give ranges, not false precision. If a wait time is
  from community reports rather than official docs, say so in approvalDetail and in uncertainties.
- difficulty: easy (self-serve, no review), moderate (review for public use or meaningful config), hard (formal
  verification / security assessment / weeks), gated (provider must grant access, paid tier or partner program before
  you can even build).
- stages: ordered phases from "create developer account" to "production". Mark waiting stages isWait=true and owner
  "provider". Each step: owner = "agent" if an AI agent can do it without the developer's login (research, drafting
  text, generating privacy-policy checklist, verifying endpoints, generating config), "you" if it needs the developer's
  account/login, legal acceptance, payment, identity/business verification, or a click to submit; "you_with_agent" if
  the agent prepares values and the developer pastes/clicks. Include exact field names and values (e.g. redirect URI
  rules, which checkbox), and deep links.
- requirements: things like privacy policy URL, verified domain, business verification, demo video, partner program
  membership, paid plan, security assessment.
- scopes: the scopes an agent product typically needs for this app (4-8), with tier and whether they trigger review.
- blockers: what actually goes wrong (exact error strings where known, e.g. "redirect_uri_mismatch", "This app is
  blocked", AADSTS codes) and what to do.
- drafts: 2-4 ready-to-paste texts the developer will need (app description, scope justification, reviewer
  instructions, demo-video script outline, support email to the provider). Use placeholders like {{YourProduct}}.
- handoff: concrete lists of what an agent can do for them vs what they must do.
- evidence.sources: every source you actually opened (id s1, s2...). Prefer official docs/policy pages. kind
  "community" for forums/blogs. Reference them via sourceIds everywhere.
- evidence.tests: ONLY things you actually executed in this session, e.g. a curl to the authorize endpoint with a fake
  client_id and what came back, fetching a discovery document, checking a console URL redirects to login. Record the
  exact command/URL and observed result. Never invent a test. Do not create accounts or apps; do not log in anywhere.
- evidence.verification: pick 5-8 of the most decision-relevant claims (wait times, review triggers, limits, costs,
  token lifetimes) and check each against a primary source. status: confirmed / corrected (you or common belief had
  it wrong; say what changed) / unverified (no primary source found) / contradicted (sources disagree). Be candid:
  corrections are valuable.
- evidence.uncertainties: what remains unknown or likely to vary.
- confidence: high only if the key claims are confirmed by official sources.

Be concrete and developer-facing. No marketing language. Keep the guide tight: quality over volume.
