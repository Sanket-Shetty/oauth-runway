import { AUTH_LABEL, ROUTE, TOOLKIT_LABEL, connectionOf } from "./connect";
import type { Guide } from "./schema";

const OWNER: Record<string, string> = { you: "You", agent: "Agent", provider: "Provider (wait)", you_with_agent: "You + agent" };

/** Plain Markdown export so a guide can be pasted into a ticket, PR or doc. */
export function guideToMarkdown(g: Guide, url?: string): string {
  const src = (ids: string[]) => (ids.length ? " " + ids.map((i) => `[${i}]`).join("") : "");
  const L: string[] = [];
  L.push(`# ${g.name}: OAuth app setup & approval guide`, "");
  const c = connectionOf(g);
  L.push(`> ${g.verdict.headline}`, "");
  if (url) L.push(`Live version: ${url}`, "");
  L.push(`Generated ${g.generatedAt.slice(0, 10)} · ${g.origin === "library" ? "curated library guide" : "generated live by agent"} · confidence: ${g.evidence.confidence}`, "");
  L.push(g.summary, "");
  L.push("## At a glance", "");
  L.push(`| | |`, `|---|---|`);
  L.push(`| Difficulty | ${g.verdict.difficulty} |`);
  L.push(`| First test connection | ${g.verdict.firstConnection} |`);
  L.push(`| Production (incl. approval wait) | ${g.verdict.production} |`);
  L.push(`| Hands-on effort | ${g.verdict.handsOnEffort} |`);
  L.push(`| Approval | ${g.verdict.approval.replace(/_/g, " ")} |`);
  L.push(`| Cost | ${g.verdict.cost ?? "None identified"} |`);
  L.push(`| How users sign in | ${AUTH_LABEL[c.authType]} |`);
  L.push(`| On Composio? | ${TOOLKIT_LABEL[c.toolkit]}${c.toolkitUrl ? ` (${c.toolkitUrl})` : ""} |`);
  L.push(`| Route to Composio | ${ROUTE[c.route].title} |`, "");
  L.push(`**How it connects.** ${c.plain}`, "");
  L.push(`**Approval, timeline & cost detail.** ${g.verdict.approvalDetail}`, "");
  L.push(`**Composio.** ${g.composio.note}`, "");
  L.push("## Steps", "");
  g.stages.forEach((s, i) => {
    L.push(`### ${i + 1}. ${s.title} — ${OWNER[s.owner]} · ${s.duration}`, "", s.summary, "");
    s.steps.forEach((st) => {
      L.push(`- [ ] **${OWNER[st.owner]}:** ${st.text}${src(st.sourceIds)}${st.url ? ` ([link](${st.url}))` : ""}`);
      if (st.detail) L.push(`  - ${st.detail}`);
    });
    L.push("", `Done when: ${s.doneWhen}`, "");
  });
  L.push("## Requirements", "");
  g.requirements.forEach((r) => L.push(`- **${r.item}** (${r.neededFor}): ${r.detail}${src(r.sourceIds)}`));
  L.push("", "## Scopes", "", "| Scope | Purpose | Tier | Triggers review |", "|---|---|---|---|");
  g.scopes.forEach((s) => L.push(`| \`${s.scope}\` | ${s.purpose} | ${s.tier} | ${s.triggersReview ? "yes" : "no"} |`));
  L.push("", "## If you get blocked", "");
  g.blockers.forEach((b) => L.push(`- **${b.title}** (${b.likelihood}). You see: ${b.symptom}. Do: ${b.whatToDo}${src(b.sourceIds)}`));
  L.push("", "## Nuances", "");
  g.nuances.forEach((n) => L.push(`- ${n.text}${src(n.sourceIds)}`));
  L.push("", "## Agent vs you", "", "**An agent can:**");
  g.handoff.agentCanDo.forEach((x) => L.push(`- ${x}`));
  L.push("", "**You must:**");
  g.handoff.youMustDo.forEach((x) => L.push(`- ${x}`));
  L.push("", "## Ready-to-paste drafts", "");
  g.drafts.forEach((d) => L.push(`### ${d.title}`, `_Used in: ${d.usedWhere}_`, "", "```", d.content, "```", ""));
  L.push("## Configuration", "");
  L.push(`- Console: ${g.config.consoleUrl ?? "n/a"}`, `- Docs: ${g.config.docsUrl ?? "n/a"}`, `- Authorize URL: \`${g.config.authorizeUrl ?? "n/a"}\``, `- Token URL: \`${g.config.tokenUrl ?? "n/a"}\``, `- PKCE: ${g.config.pkce}`, `- Tokens: ${g.config.refreshTokens}`, `- Redirect URIs: ${g.config.redirectUri}`, "");
  L.push("## Evidence", "", "### What we tested", "");
  g.evidence.tests.forEach((t) => L.push(`- [${t.status}] ${t.name} (${t.date}): ${t.result}`));
  L.push("", "### Claims checked", "");
  g.evidence.verification.forEach((v) => L.push(`- **${v.status}**: ${v.claim}. ${v.note}${src(v.sourceIds)}`));
  L.push("", "### Still uncertain", "");
  g.evidence.uncertainties.forEach((u) => L.push(`- ${u}`));
  L.push("", "### Sources", "");
  g.evidence.sources.forEach((s) => L.push(`- [${s.id}] [${s.title}](${s.url}) (${s.kind.replace("_", " ")})${s.note ? ": " + s.note : ""}`));
  return L.join("\n") + "\n";
}
