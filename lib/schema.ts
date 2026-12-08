import { z } from "zod/v4";

/**
 * One guide = everything a developer needs to get a provider OAuth app from
 * "nothing" to "my users can connect in production".
 *
 * Every field is required (nullable where a value may not exist) so the same
 * schema works for curated guides, the live agent's structured output, and
 * validation of stored JSON.
 */

export const Owner = z.enum(["you", "agent", "provider", "you_with_agent"]);
export type Owner = z.infer<typeof Owner>;

export const Difficulty = z.enum(["easy", "moderate", "hard", "gated"]);
export type Difficulty = z.infer<typeof Difficulty>;

export const Source = z.object({
  id: z.string().describe("Short id like s1, s2 used by sourceIds elsewhere"),
  title: z.string(),
  url: z.string(),
  kind: z.enum(["official_docs", "provider_policy", "composio_docs", "community", "probe"]),
  note: z.string().nullable().describe("What this source supports, in one line"),
});

export const Step = z.object({
  text: z.string().describe("Imperative instruction, one action"),
  owner: Owner,
  detail: z.string().nullable().describe("Exact values, field names, gotchas for this step"),
  url: z.string().nullable().describe("Deep link to the console page or doc for this step"),
  sourceIds: z.array(z.string()),
});

export const Stage = z.object({
  title: z.string(),
  owner: Owner.describe("Who drives this stage overall"),
  duration: z.string().describe("Hands-on time or wait time, e.g. '10 min' or '3-6 weeks wait'"),
  isWait: z.boolean().describe("True if this stage is mostly waiting on the provider"),
  summary: z.string(),
  steps: z.array(Step),
  doneWhen: z.string().describe("Exit criterion the developer can check"),
});

export const Requirement = z.object({
  item: z.string(),
  neededFor: z.enum(["development", "production", "both"]),
  detail: z.string(),
  sourceIds: z.array(z.string()),
});

export const Scope = z.object({
  scope: z.string(),
  purpose: z.string(),
  tier: z.enum(["basic", "sensitive", "restricted", "gated", "unknown"]),
  triggersReview: z.boolean(),
  note: z.string().nullable(),
});

export const Blocker = z.object({
  title: z.string(),
  likelihood: z.enum(["common", "occasional", "rare"]),
  symptom: z.string().describe("What the developer sees (error text, email, status)"),
  whatToDo: z.string(),
  sourceIds: z.array(z.string()),
});

export const Draft = z.object({
  title: z.string().describe("e.g. 'Scope justification for gmail.modify'"),
  usedWhere: z.string().describe("Which form field / email this goes into"),
  content: z.string(),
});

export const Test = z.object({
  name: z.string(),
  method: z.string().describe("What was actually executed (request, URL, inputs)"),
  result: z.string().describe("What was observed"),
  status: z.enum(["pass", "fail", "inconclusive"]),
  date: z.string(),
});

export const Verification = z.object({
  claim: z.string(),
  status: z.enum(["confirmed", "corrected", "unverified", "contradicted"]),
  note: z.string().describe("What was checked and, if corrected, what changed"),
  sourceIds: z.array(z.string()),
});

export const Guide = z.object({
  slug: z.string(),
  name: z.string(),
  website: z.string(),
  category: z.string(),
  generatedAt: z.string(),
  origin: z.enum(["library", "live"]),
  summary: z.string().describe("2-3 sentence honest bottom line for a developer"),
  verdict: z.object({
    difficulty: Difficulty,
    headline: z.string().describe("One line, e.g. 'Self-serve in 15 minutes; review only for public listing'"),
    firstConnection: z.string().describe("SHORT (max ~6 words): time until the developer's own test account can connect, e.g. '20-45 min'"),
    production: z.string().describe("SHORT (max ~8 words): time until any user can connect incl. approval wait, e.g. '1.5-4 months (restricted scopes)'"),
    handsOnEffort: z.string().describe("SHORT (max ~6 words): total active work excluding waiting, e.g. '4-8 hours'"),
    approval: z.enum(["none", "optional", "required_for_public", "required_always"]),
    approvalDetail: z.string().describe("2-4 sentences: what review applies, when, how long, and whether timings are official or community-reported"),
    cost: z.string().nullable().describe("SHORT (max ~10 words): money required, e.g. '$550-6,000/yr CASA assessment'; null if free"),
  }),
  composio: z.object({
    managedAuth: z.enum(["available", "not_available", "unknown"]),
    note: z.string().describe("What managed auth means for this app and when to bring your own app"),
  }),
  config: z.object({
    consoleUrl: z.string().nullable(),
    docsUrl: z.string().nullable(),
    authorizeUrl: z.string().nullable(),
    tokenUrl: z.string().nullable(),
    pkce: z.enum(["required", "supported", "not_supported", "unknown"]),
    refreshTokens: z.string().describe("Lifetime / rotation behaviour of access and refresh tokens"),
    redirectUri: z.string().describe("Rules for redirect URIs (https only? localhost allowed? exact match?)"),
  }),
  stages: z.array(Stage),
  requirements: z.array(Requirement),
  scopes: z.array(Scope),
  blockers: z.array(Blocker),
  nuances: z.array(z.object({ text: z.string(), sourceIds: z.array(z.string()) })),
  handoff: z.object({
    agentCanDo: z.array(z.string()),
    youMustDo: z.array(z.string()),
  }),
  drafts: z.array(Draft),
  evidence: z.object({
    confidence: z.enum(["high", "medium", "low"]),
    sources: z.array(Source),
    tests: z.array(Test),
    verification: z.array(Verification),
    uncertainties: z.array(z.string()),
  }),
});

export type Guide = z.infer<typeof Guide>;
export type Stage = z.infer<typeof Stage>;
export type Source = z.infer<typeof Source>;
