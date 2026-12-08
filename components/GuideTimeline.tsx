"use client";

import { useEffect, useMemo, useState } from "react";
import type { Guide } from "@/lib/schema";
import { planStages } from "@/lib/timeline";
import { ProjectTimeline, type TimelineAccent, type TimelineItem } from "@/components/ui/project-timeline";

const OWNER: Record<string, { label: string; accent: TimelineAccent }> = {
  you: { label: "You", accent: "sky" },
  agent: { label: "Agent", accent: "violet" },
  provider: { label: "Provider", accent: "amber" },
  you_with_agent: { label: "You + agent", accent: "emerald" },
};

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * The guide's stages as a projected calendar: each stage is a bar that starts when the previous one
 * ends, beginning today. Bars fill from the steps checked off in the guide.
 */
export default function GuideTimeline({ g, done }: { g: Guide; done: Record<string, boolean> }) {
  // "Today" is the reader's date, so this renders after mount only (the server has no business guessing it).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const { planned, totalDays } = useMemo(() => planStages(g.stages), [g]);

  const view = useMemo(() => {
    if (!now) return null;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const lead = (today.getTime() - monday.getTime()) / 86_400_000;

    const items: TimelineItem[] = g.stages.map((st, si) => {
      const p = planned[si];
      const checked = st.steps.filter((_, i) => done[`${si}.${i}`]).length;
      const progress = st.steps.length ? Math.round((checked / st.steps.length) * 100) : 0;
      const owner = OWNER[st.owner] ?? OWNER.you;
      const status =
        progress >= 100 ? "Completed"
        : progress > 0 ? "In progress"
        : p.ongoing ? "Ongoing upkeep"
        : st.isWait || st.owner === "provider" ? "Provider review"
        : "Planned";
      return {
        id: `stage-${si}`,
        title: `${si + 1}. ${st.title}`,
        shortTitle: `${si + 1}`,
        owner: owner.label,
        accent: owner.accent,
        start: (lead + p.startDay) / 7,
        duration: p.days / 7,
        progress,
        status,
        milestone: si === g.stages.length - 1 || p.ongoing,
        durationLabel: p.ongoing ? `${st.duration} (shown as a marker)` : st.duration,
      };
    });

    const liveDays = planned.filter((p) => !p.ongoing).reduce((n, p) => Math.max(n, p.startDay + p.days), 0) || totalDays;
    const finish = new Date(today);
    finish.setDate(today.getDate() + Math.ceil(liveDays));
    const weeks = Math.min(60, Math.max(4, Math.ceil((lead + totalDays) / 7) + 1));
    const span =
      liveDays < 2 ? `about ${Math.max(1, Math.round(liveDays * 8))} working hours`
      : liveDays < 14 ? `about ${Math.round(liveDays)} days`
      : `about ${Math.round(liveDays / 7)} weeks`;
    const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

    return {
      items,
      weeks,
      startDate: iso(monday),
      today: iso(today),
      description: `Starting today, ${g.name.split(" (")[0]} could be fully live around ${fmt.format(finish)} (${span}). Stages run back to back at the midpoint of each estimate; bars fill as you check off steps.`,
    };
  }, [now, g, planned, totalDays, done]);

  if (!view) return <div className="timeline-slot" aria-hidden />;

  return (
    <ProjectTimeline
      className="w-full max-w-none timeline-card"
      title="Projected timeline"
      description={view.description}
      items={view.items}
      weeks={view.weeks}
      startDate={view.startDate}
      today={view.today}
      defaultZoom={view.weeks > 16 ? "months" : "weeks"}
      minDuration={1 / 7}
      progressLabel="Of projected time"
    />
  );
}
