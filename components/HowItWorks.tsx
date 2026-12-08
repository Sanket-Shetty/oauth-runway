"use client";

import { PlaneTakeoff } from "lucide-react";
import { BentoFeatures } from "@/components/ui/animated-bento-features";

/** The reference bento grid, with OAuth Runway's story: catalog → evidence → readiness → one click → requirements. */
export default function HowItWorks() {
  return (
    <BentoFeatures
      id="how"
      className="mt-10 bg-transparent px-0 sm:px-0"
      accent="var(--accent)"
      fontFamily="var(--display)"
      logo={<PlaneTakeoff className="h-[46%] w-[46%] text-white" strokeWidth={2.2} aria-hidden />}
      heading={<>From an app Composio doesn&apos;t support to a working connection, <span style={{ color: "var(--accent)" }}>step by step</span></>}
      liveLabel="Approval readiness"
      formatGauge={(v) => `${Math.round(v * 100)}% ready`}
      actionLabel="Generate guide"
      flowLabels={["Provider docs", "Live probes", "Web search", "Scope policies", "Reviews"]}
      coinGlyphs={["$", "✓", "#", "⚿", "⏱", "§"]}
      features={{
        connect: {
          title: "100 apps, one place",
          description: "Gmail, Slack, Salesforce, Shopify and 96 more. Every guide follows the same shape, so you can compare setup paths at a glance.",
        },
        performance: {
          title: "Track your approval progress",
          description: "Check off steps as you go. See who is up next (you, an agent, or the provider) and share a live status link with your team.",
        },
        action: {
          title: "Not on Composio? One click",
          description: "The agent checks Composio's app list, finds how the app signs users in, tests its API, and writes the steps to add it yourself, in 1–3 minutes.",
        },
        assets: {
          title: "Every requirement, unboxed",
          description: "Cost, review gates, scopes, keys, wait times and policies: everything that blocks approval, in one place, before you start.",
        },
        flow: {
          title: "Evidence flows into every guide",
          description: "Docs, live endpoint probes, search and scope policies feed the agent. Claims it could not open are marked unverified, never guessed.",
        },
      }}
    />
  );
}
