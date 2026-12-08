# OAuth Runway

**How long until your users can connect the app?** Guides for creating a provider OAuth app and getting it approved, written for developers building AI agents.

Look up an app to see:

- the difficulty;
- how long until your own test account connects, and how long until *any* user can (including the provider's review wait);
- the hands-on effort and any cost;
- which scopes trigger review;
- the blockers you'll hit, with their exact error text;
- ready-to-paste drafts;
- which steps an agent can do for you and where you take over.

If the app isn't in the library, an agent investigates it live, and you watch it search, read, and test the provider's endpoints.

## Run it

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY for live generation
npm run dev                  # http://localhost:3100
```

Library guides work without a key. Other scripts:

- `npm run validate`: schema-check every guide and verify each `sourceId` points at a real source.
- `npm run test:parse`: feed the guide parser every guide with 8 kinds of corruption (unescaped quotes, prose around the JSON, trailing commas, truncation, wrong enum casing, missing fields, all at once) plus junk inputs. No API calls.
- `npm run test:timeline`: check the duration parser behind the projected timeline against real duration strings.
- `npm run probe`: re-run the live endpoint probes for the library.
- `npm run typecheck`
- `npm run check-key`: one tiny Haiku call (16 output tokens) to confirm the key in `.env.local` works and has credits.

**Model and spend.** The live agent's settings come from env (see `.env.example`):
- `OAUTH_RUNWAY_MODEL` defaults to `claude-opus-5-5`. The demo ran on `claude-haiku-5-5`.
- `OAUTH_RUNWAY_EFFORT` is `low`, `medium` or `high`.
- `OAUTH_RUNWAY_MAX_RUN_USD` caps each run.

A cost meter streams to the UI. When a run passes 70% of its cap, the agent stops researching and writes the guide from what it has. If your key is scoped to a workspace, set `ANTHROPIC_WORKSPACE_ID`.

Measured on Haiku 5.5 at low effort:

| App | Time | Cost | Tokens in / out | Searches |
|---|---|---|---|---|
| Notion | 71 s | ≈ $0.034 | 67K / 15K | 2 |
| Xero | ~85 s | ≈ $0.058 | 88K / 18K | 4 |
| Airtable | not recorded | ≈ $0.045 | not recorded | not recorded |

The Airtable run is the regression check for a failure seen earlier. That earlier run ended with "Invalid JSON … position 20483": the model left a quote unescaped, and the one repair pass failed too. Since the fix, the Airtable run produces a 5-stage, 12-step guide with 4 probes.

**Deploy:** any Node host works, and Vercel needs no config. Set `ANTHROPIC_API_KEY`. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` so live-generated guides keep their share links. The generate route streams for up to 300 s.

## What's here

| Part | Where |
|---|---|
| Library: 8 curated guides chosen to span the different setup challenges | `data/guides/*.json` |
| Catalog of 100 OAuth apps, with Composio managed-auth status. Any app without a guide generates live | `lib/catalog.ts` |
| Live agent: investigate → write → deterministic check | `lib/agent.ts`, `app/api/generate` |
| Progress tracking: a status board per guide (who's up next, % done, a tracker per stage), a sticky progress bar, and a share link that encodes progress in the URL (`?progress=…`). The home page lists every integration in progress. All of it is stored in the browser only | `components/GuideView.tsx`, `lib/progress.ts`, `components/HomeSections.tsx` |
| Projected timeline: each stage becomes a bar on a calendar, starting today and running back to back. Bars are coloured by who does the work and fill as steps are checked off. The final stage is a milestone. A small parser turns duration text such as "3-5 business days" or "Up to 10 business days + up to 10 weeks" into days | `components/GuideTimeline.tsx`, `components/ui/project-timeline.tsx`, `lib/timeline.ts` |
| Robust guide parsing. Model output passes through these stages in order:<br>1. JSON repair (`jsonrepair`)<br>2. normalisation: enum synonyms, type coercion, defaults<br>3. dropping invalid items<br>4. the zod schema<br>Only after all four can a single model repair pass run. Failed drafts are saved to `.data/failed/` for debugging, and the user sees a plain-language error | `lib/guide-parse.ts`, `lib/agent.ts` |
| UI built with Tailwind v4 and the shadcn layout (`components/ui`, `lib/utils.ts` `cn()`):<br>- dark theme by default, with a light-mode toggle saved per browser and applied before first paint<br>- animated "How it works" bento on the home page<br>Tailwind runs through the Turbopack loader without Preflight, so it adds utilities without resetting the app's own styles | `app/globals.css`, `components/ThemeToggle.tsx`, `components/HowItWorks.tsx`, `components/ui/` |
| Developer / Plain English view: the plain view explains the process for non-developers and hides scopes, config and evidence detail | `components/GuideView.tsx` |
| Live run tracker: 4 phases with an estimated progress bar and time left, plus the activity log and a cost meter | `components/LiveGenerate.tsx` |
| Credential-free probes: authorize endpoint, discovery metadata, console login wall | `lib/probes.ts` |
| Guide schema, shared by library, agent output and validation | `lib/schema.ts` |
| Method and evidence page: test log, corrections, unverified claims, independent audit | `/method` |
| Share: stable URL per guide, Markdown export (`/guides/<slug>/md`), per-browser step checklist | |

## Key decisions

1. **Answer the question developers actually have.** "Can I get OAuth working?" is almost always yes within an hour. The real question is how long until arbitrary users can connect. Every verdict separates four things:
   - first test connection;
   - production-ready, including the provider's wait;
   - hands-on effort;
   - cost.
2. **Scopes, not app creation, set the timeline.** Creating the app takes minutes everywhere. What adds weeks:
   - Gmail: restricted scopes need a security assessment (CASA).
   - LinkedIn: Company Page scopes need Community Management API approval.
   - Slack: the read rate limits apply to apps not approved for the Marketplace.
   - Outlook: Mail.Read needs admin consent in each customer's tenant.

   Each guide flags which scopes trigger review, so a developer can choose a narrower path, such as `gmail.send` only.
3. **Every step has an owner:** you, agent, you + agent, or waiting on the provider. The runway bar shows the whole path at a glance. The line between agent and human is drawn where the provider requires login, legal acceptance, payment, identity checks, or the submit click.
4. **Composio-aware, not Composio-only.** Composio provides managed OAuth for 139 toolkits, while 558 require your own app. The guides say when managed auth is enough and when to bring your own app: branding, rate limits, extra scopes, custom instances. They also flag where provider rules now conflict with Composio's own docs (see below).
5. **Pick apps for varied setup challenges, not popularity.** Each of the 8 library apps is a different kind of gate:

   | Kind of gate | App |
   |---|---|
   | Self-serve | GitHub |
   | Each customer's admin must approve or install | Salesforce, Outlook |
   | Marketplace review plus rate limits | Slack |
   | Formal security assessment | Gmail |
   | Partner product approval | LinkedIn |
   | App store review plus platform rules | Shopify |
   | Money | X |

   A new app usually resembles one of these.
6. **Evidence is structured, and honesty is enforced in code, not just prompted.** A test means a request that actually ran. Claims are re-checked against primary sources and labelled confirmed, corrected, unverified, or contradicted. In live generation, code (not the model) does two things:
   - it writes the test log from the probes that actually ran;
   - it downgrades any "confirmed" claim whose source the agent never opened.

## How agents were used

- **Library guides:** one research agent per app, in parallel. Each read the provider docs and community reports, ran credential-free probes, and re-checked 5–8 decision-relevant claims against primary sources. A separate auditor agent then re-checked a sample from every guide without seeing the research agents' reasoning (`data/audit.json`, shown on `/method`).
- **Live generation:** Claude (set by `OAUTH_RUNWAY_MODEL`) runs on the Messages API in two phases:
  1. It investigates with web search, web fetch and three probe tools.
  2. It writes the guide as JSON against the zod schema's JSON Schema. Constrained decoding (structured outputs) rejected this schema as "compiled grammar is too large". So the server validates the JSON with zod and, on failure, sends the model one repair pass listing the issues.

  Every search, page read, probe and running cost streams to the UI. On non-Haiku models, server-side refusal fallback is on. Haiku 5.5 does not accept that parameter.

## Real setup attempt: GitHub

With the account owner signed in, I followed the GitHub guide in a browser, then deleted the app. No client secret was generated or stored.

**What matched the guide:**
- The app went live with no review. Hands-on time was about 3 minutes.
- The client ID started with `Ov23li`.
- Token expiry (8 hours) was on by default.
- PKCE with S256 was accepted. `plain` was rejected with HTTP 400 and an explicit message.

**What the attempt corrected:** the form no longer says "Authorization callback URL". It says "Redirect URIs" (up to 10), each with an "Allow wildcard matching" checkbox, and subpaths are rejected unless that's ticked. The guide's step was rewritten.

**What only a real attempt could show:**
- Loopback redirect URIs ignore the port: `localhost:9999` was accepted when only `:3100` was registered.
- Omitting `redirect_uri` falls back to the first registered URI.
- A brand-new app's consent screen warns "Created less than a day ago" and "Fewer than 10 GitHub users".
- Deleting the app is asynchronous.
- The token endpoint answers a real client ID with no secret with `incorrect_client_credentials`, but answers a fake client ID with a 404.

All 9 results are in the guide's Evidence tab.

## What we learned: corrections from checking

The library contains 192 sources and 59 live probes (50 pass, 9 inconclusive). Of 63 decision-relevant claims re-checked, 29 were confirmed, 25 corrected, 5 contradicted and 4 unverified.

The independent auditor sampled 24 claims (3 per guide): 23 held and 1 needed a fix. The Salesforce guide said the "Use Any API Client" permission bypasses the block on uninstalled connected apps; Salesforce removed that in Dec 2025. The guide is now corrected.

Notable corrections, mostly where common belief or older docs are now wrong:

- **X:** there's no Free/Basic tier for new developers. Since Feb 2026 it's prepaid pay-per-use, and self-serve terms limit you to "a limited number of end-users". Projects are gone, and calls fail with `client-not-enrolled` unless the app is set to Pay-per-use + Production.
- **Outlook:** since late 2025, new tenants' default consent policy stops users approving Mail.Read and Calendars.*, so each customer's IT admin must approve. Being a verified publisher doesn't remove this.
- **Gmail:** `gmail.compose` and `gmail.metadata` are *restricted*, not sensitive. `gmail.send` is the only sensitive core scope, which makes it the no-CASA path.
- **Slack:** apps not approved for the Marketplace get 1 request/min and 15 messages per call on `conversations.history`. An AI agent that reads messages effectively needs Marketplace approval.
- **Salesforce:** new connected apps are blocked since Spring '26, so you build External Client Apps. Since July 2026, PKCE, refresh rotation and a 30-day idle refresh-token expiry are switched on and locked.
- **Shopify:** offline tokens now expire after 1 h with rotating refresh tokens. App Store rule 2.3.1 forbids asking merchants to type their shop domain. Public apps need an IP allowlist since Nov 2026.
- **GitHub:** OAuth Apps now allow 10 callback URLs and expiring tokens. PKCE is supported (S256).
- **LinkedIn:** the web flow has no PKCE. The "only product on the app" rule applies only to Community Management's Development tier.
- **Conflicts with Composio's docs:**
  - Composio's Salesforce guide says to untick PKCE, which new apps no longer allow.
  - Composio's Shopify connect flow asks for the shop subdomain, which App Store rule 2.3.1 forbids.
  - Composio's managed Gmail app requests the restricted full-mailbox scope.

## Limitations

- **Review wait times are the least certain part.** Most providers publish no review deadline (SLA), so many ranges come from community reports. Each guide says so in its approval note and Evidence tab.
- **No provider approvals were completed.** No paid tiers were bought and no security assessments run. Probes only reach what an anonymous request can see. Several providers (Slack, Microsoft, Shopify) reject an unknown client only after the user signs in, so those probes are "inconclusive" by design.
- **Live guides are shallower than library guides.** They get one investigation pass and no separate audit. On the cheap Haiku/low-effort setting the agent opens only a few pages. The code check then marks most claims "unverified" rather than "confirmed": in the Xero demo, all 6 claims were "unverified". That label is honest but thin. Treat wait-time estimates as a starting point, and set a larger model or effort for deeper guides.
- **Storage and rate limits are demo-grade.** Without Redis, generated guides live on local disk (or per-instance `/tmp` on serverless). The per-IP rate limit is in-memory.
- **The projected timeline is an estimate built on top of estimates.** It assumes stages run one after another, takes the midpoint of each range, and takes the longest option when a stage lists alternatives. Review rounds that bounce back are not modelled. Each bar's detail panel shows the guide's original duration text.
- **Guides go stale.** Every guide is dated, and the remedy is to re-run the agent.
