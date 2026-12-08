"use client";

/**
 * PrequelUI Animate — MIT — https://prequeluianimate.terravidhal.me
 *
 * Integrated for OAuth Runway with two additive changes:
 *  - `minDuration` prop: the shortest bar in weeks (default 1). OAuth setup mixes
 *    10-minute stages with month-long reviews, so guides pass 1/7 (one day).
 *  - `durationLabel` on an item: shown in the detail panel instead of "N weeks",
 *    so the guide's own estimate ("3-6 weeks wait") is never re-rounded.
 *  - `progressLabel` prop: caption for the header figure, which is weighted by duration.
 *  - `shortTitle` on an item: shown inside bars too narrow for the full title.
 * It also uses the shared `cn` helper from lib/utils.
 */

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CalendarDays, Check, Clock, Diamond, TrendingUp, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const subscribe = () => () => {};

function useHydratedReducedMotion() {
  const reduce = useReducedMotion() ?? false;
  const mounted = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? reduce : false;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export type TimelineAccent = "sky" | "violet" | "amber" | "emerald" | "rose";

export type TimelineItem = {
  id: string;
  title: string;
  /** Person leading the work. */
  owner?: string;
  /** Zero-based start week inside the range. */
  start: number;
  /** Length of the bar in weeks. */
  duration: number;
  /** Completion from 0 to 100. */
  progress?: number;
  accent?: TimelineAccent;
  /** Renders a diamond at the end of the bar. */
  milestone?: boolean;
  /** Short status label shown in the detail panel. */
  status?: string;
  /** Human duration shown in the detail panel (overrides "N weeks"). */
  durationLabel?: string;
  /** Label for bars too narrow for the title (e.g. "3"). */
  shortTitle?: string;
};

export type ProjectTimelineProps = React.ComponentProps<"div"> & {
  items: TimelineItem[];
  title?: string;
  description?: string;
  /** Number of weeks in the range. @default 12 */
  weeks?: number;
  /** ISO date of the first day of the range. @default "2026-01-05" */
  startDate?: string;
  /** ISO date highlighted with a vertical marker. */
  today?: string;
  /** Initial zoom level. @default "weeks" */
  defaultZoom?: "weeks" | "months";
  /** Shortest bar, in weeks. @default 1 */
  minDuration?: number;
  /** Caption under the duration-weighted progress figure. @default "Overall progress" */
  progressLabel?: string;
  /** Called when a bar is selected. */
  onSelect?: (item: TimelineItem) => void;
};

type Zoom = "weeks" | "months";

const ACCENTS: Record<TimelineAccent, { bar: string; fill: string; text: string; dot: string }> = {
  sky: { bar: "border-sky-500/30 bg-sky-500/10", fill: "bg-sky-500/45", text: "text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  violet: { bar: "border-violet-500/30 bg-violet-500/10", fill: "bg-violet-500/45", text: "text-violet-700 dark:text-violet-300", dot: "bg-violet-500" },
  amber: { bar: "border-amber-500/30 bg-amber-500/10", fill: "bg-amber-500/45", text: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  emerald: { bar: "border-emerald-500/30 bg-emerald-500/10", fill: "bg-emerald-500/45", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  rose: { bar: "border-rose-500/30 bg-rose-500/10", fill: "bg-rose-500/45", text: "text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
};

const AVATAR_TONES = [
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function toneFor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 9973;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0];
}

function parseDate(value: string): Date {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return new Date(2026, 0, 5);
  return date;
}

function addWeeks(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + Math.round(amount * 7));
  return next;
}

function addDays(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

const ZOOM_OPTIONS: { id: Zoom; label: string }[] = [
  { id: "weeks", label: "Weeks" },
  { id: "months", label: "Months" },
];

/**
 * A project timeline with an animated week and month scale, progress bars,
 * milestone markers, a today line, a keyboard-navigable set of bars and a
 * detail panel that updates as the selection changes.
 *
 * @requires react, motion/react, lucide-react
 */
export function ProjectTimeline({
  items,
  title = "Project timeline",
  description = "Every workstream across the quarter, from kickoff to release.",
  weeks = 12,
  startDate = "2026-01-05",
  today,
  defaultZoom = "weeks",
  minDuration = 1,
  progressLabel = "Overall progress",
  onSelect,
  className,
  ...props
}: ProjectTimelineProps) {
  const reduce = useHydratedReducedMotion();
  const [zoom, setZoom] = React.useState<Zoom>(defaultZoom);
  const [selectedId, setSelectedId] = React.useState<string | null>(items[0]?.id ?? null);
  const barRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const zoomRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const span = Math.max(4, weeks);
  const base = React.useMemo(() => parseDate(startDate), [startDate]);
  const minDur = Math.max(0.01, minDuration);

  const dayFormatter = React.useMemo(() => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }), []);
  const monthFormatter = React.useMemo(() => new Intl.DateTimeFormat("en-US", { month: "short" }), []);
  const longFormatter = React.useMemo(() => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }), []);

  const cells = React.useMemo(() => {
    return Array.from({ length: span }, (_, index) => {
      const date = addWeeks(base, index);
      const previous = index > 0 ? addWeeks(base, index - 1) : null;
      return {
        index,
        day: dayFormatter.format(date),
        month: monthFormatter.format(date),
        monthStart: !previous || previous.getMonth() !== date.getMonth(),
      };
    });
  }, [base, span, dayFormatter, monthFormatter]);

  const activeId = selectedId && items.some((item) => item.id === selectedId) ? selectedId : (items[0]?.id ?? null);
  const active = items.find((item) => item.id === activeId) ?? null;

  const overall = React.useMemo(() => {
    if (items.length === 0) return 0;
    const totalWeight = items.reduce((total, item) => total + Math.max(minDur, item.duration), 0);
    const weighted = items.reduce((total, item) => total + Math.max(0, Math.min(100, item.progress ?? 0)) * Math.max(minDur, item.duration), 0);
    return totalWeight === 0 ? 0 : Math.round(weighted / totalWeight);
  }, [items, minDur]);

  const todayOffset = React.useMemo(() => {
    if (!today) return null;
    const offset = (parseDate(today).getTime() - base.getTime()) / (7 * 24 * 60 * 60 * 1000);
    if (offset < 0 || offset > span) return null;
    return offset;
  }, [today, base, span]);

  const clamp = (item: TimelineItem) => {
    const clampedStart = Math.max(0, Math.min(item.start, span - minDur));
    const clampedDuration = Math.max(minDur, Math.min(Math.max(minDur, item.duration), span - clampedStart));
    return { clampedStart, clampedDuration };
  };

  const rangeLabel = (item: TimelineItem) => {
    const { clampedStart, clampedDuration } = clamp(item);
    const start = addWeeks(base, clampedStart);
    const end = addDays(addWeeks(base, clampedStart + clampedDuration), -1);
    return end <= start ? longFormatter.format(start) : `${longFormatter.format(start)} – ${longFormatter.format(end)}`;
  };

  const select = (item: TimelineItem) => {
    setSelectedId(item.id);
    onSelect?.(item);
  };

  const moveSelection = (event: React.KeyboardEvent<HTMLButtonElement>, item: TimelineItem) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = items.findIndex((entry) => entry.id === item.id);
    let target: TimelineItem | undefined;
    if (event.key === "Home") target = items[0];
    else if (event.key === "End") target = items[items.length - 1];
    else {
      const offset = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
      target = items[(index + offset + items.length) % items.length];
    }
    if (target) {
      select(target);
      barRefs.current.get(target.id)?.focus();
    }
  };

  const handleZoomKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: Zoom) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next: Zoom = current === "weeks" ? "months" : "weeks";
    setZoom(next);
    zoomRefs.current.get(next)?.focus();
  };

  const minWidth = 150 + span * (zoom === "weeks" ? 56 : 34);
  const durationText = (item: TimelineItem) => {
    if (item.durationLabel) return item.durationLabel;
    const w = Math.max(minDur, item.duration);
    if (w < 1) return `${Math.max(1, Math.round(w * 7))} day${Math.round(w * 7) === 1 ? "" : "s"}`;
    return `${Math.round(w * 10) / 10} ${w === 1 ? "week" : "weeks"}`;
  };

  return (
    <div
      data-slot="project-timeline"
      className={cn("flex w-full max-w-5xl flex-col gap-4 rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6", className)}
      {...props}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-md bg-primary/10 text-primary">
              <CalendarDays className="size-3.5" aria-hidden="true" />
            </span>
            <h3 className="text-lg font-semibold tracking-[-0.01em]">{title}</h3>
          </div>
          <p className="text-sm leading-5 text-muted-foreground">{description}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden flex-col items-end gap-0.5 sm:flex">
            <span className="flex items-center gap-1 text-sm font-semibold tabular-nums">
              <TrendingUp className="size-3.5 text-emerald-500" aria-hidden="true" />
              {overall}%
            </span>
            <span className="whitespace-nowrap text-[10px] uppercase tracking-wide text-muted-foreground">{progressLabel}</span>
          </div>
          <div role="radiogroup" aria-label="Timeline zoom" className="inline-flex rounded-lg bg-muted p-0.5">
            {ZOOM_OPTIONS.map((option) => {
              const selected = zoom === option.id;
              return (
                <button
                  key={option.id}
                  ref={(element) => {
                    if (element) zoomRefs.current.set(option.id, element);
                    else zoomRefs.current.delete(option.id);
                  }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setZoom(option.id)}
                  onKeyDown={(event) => handleZoomKeyDown(event, option.id)}
                  className={cn(
                    "relative cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-muted",
                    selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {selected ? (
                    <motion.span
                      layoutId="timeline-zoom-pill"
                      className="absolute inset-0 rounded-md bg-background shadow-sm"
                      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
                    />
                  ) : null}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <div style={{ minWidth }}>
          <div className="flex">
            <div className="w-[150px] shrink-0 border-r border-border bg-muted/20">
              <div className="flex h-10 items-center border-b border-border px-3 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Workstream
              </div>
              {items.map((item) => {
                const accent = ACCENTS[item.accent ?? "sky"];
                return (
                  <div key={item.id} className="flex h-14 flex-col justify-center gap-0.5 border-b border-border/60 px-3 last:border-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 shrink-0 rounded-full", accent.dot)} aria-hidden="true" />
                      <span className="truncate text-xs font-medium" title={item.title}>{item.title}</span>
                      {item.milestone ? <Diamond className="size-2.5 shrink-0 text-amber-500" aria-hidden="true" /> : null}
                    </div>
                    {item.owner ? (
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                        <span className={cn("grid size-3.5 place-items-center rounded-full text-[7px] font-semibold", toneFor(item.owner))} aria-hidden="true">
                          {initials(item.owner)}
                        </span>
                        <span className="truncate">{item.owner}</span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="relative flex-1">
              <div className="grid h-10 border-b border-border bg-muted/20" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
                {cells.map((cell) => (
                  <div key={cell.index} className="flex items-end overflow-hidden border-l border-border/50 px-1 pb-1 text-[10px] text-muted-foreground first:border-l-0">
                    <span className="truncate">{zoom === "weeks" ? cell.day : cell.monthStart ? cell.month : ""}</span>
                  </div>
                ))}
              </div>

              <div className="relative">
                <div className="pointer-events-none absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }} aria-hidden="true">
                  {cells.map((cell) => (
                    <div key={cell.index} className="border-l border-border/40 first:border-l-0" />
                  ))}
                </div>

                {items.map((item) => {
                  const accent = ACCENTS[item.accent ?? "sky"];
                  const { clampedStart, clampedDuration } = clamp(item);
                  const left = (clampedStart / span) * 100;
                  const width = (clampedDuration / span) * 100;
                  const progress = Math.max(0, Math.min(100, item.progress ?? 0));
                  const selected = activeId === item.id;
                  return (
                    <div key={item.id} className="relative flex h-14 items-center border-b border-border/60 last:border-0">
                      <motion.button
                        ref={(element) => {
                          if (element) barRefs.current.set(item.id, element);
                          else barRefs.current.delete(item.id);
                        }}
                        type="button"
                        layout={reduce ? false : true}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => select(item)}
                        onFocus={() => setSelectedId(item.id)}
                        onKeyDown={(event) => moveSelection(event, item)}
                        aria-label={`${item.title}, ${rangeLabel(item)}, ${progress}% complete`}
                        aria-pressed={selected}
                        style={{ left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, minWidth: 40 }}
                        className={cn(
                          "absolute inset-y-2.5 flex cursor-pointer items-center gap-1 overflow-hidden rounded-md border p-0 text-left transition-shadow",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                          accent.bar,
                          selected ? "shadow-sm ring-2 ring-primary/50" : "hover:shadow-sm",
                        )}
                      >
                        <motion.span
                          className={cn("absolute inset-y-0 left-0", accent.fill)}
                          initial={reduce ? false : { width: 0 }}
                          animate={{ width: `${progress}%` }}
                          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 24 }}
                          aria-hidden="true"
                        />
                        <span className="relative z-10 truncate px-1.5 text-[10px] font-semibold text-foreground">
                          {item.shortTitle && clampedDuration * (zoom === "weeks" ? 56 : 34) < 110 ? item.shortTitle : item.title}
                        </span>
                        {item.milestone ? (
                          <span className="relative z-10 ml-auto mr-1.5 size-2 shrink-0 rotate-45 rounded-[1px] bg-amber-500" aria-hidden="true" />
                        ) : null}
                      </motion.button>
                    </div>
                  );
                })}

                {todayOffset !== null ? (
                  <div className="pointer-events-none absolute bottom-0 top-0 z-20" style={{ left: `${(todayOffset / span) * 100}%` }} aria-hidden="true">
                    <div className="relative h-full w-px bg-rose-500/70">
                      <span className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-rose-500 px-1.5 py-px text-[9px] font-semibold text-white">
                        Today
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No workstreams in this range.</p>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        {active ? (
          <motion.div
            key={active.id}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduce ? 0 : 0.24, ease: EASE }}
            className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", ACCENTS[active.accent ?? "sky"].dot)} aria-hidden="true" />
                <h4 className="text-sm font-semibold">{active.title}</h4>
                {active.milestone ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                    <Diamond className="size-2.5" aria-hidden="true" />
                    Milestone
                  </span>
                ) : null}
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {active.status ?? "In progress"}
              </span>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <UserRound className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {active.owner ? (
                  <span className="flex items-center gap-1.5">
                    <span className={cn("grid size-5 place-items-center rounded-full text-[8px] font-semibold", toneFor(active.owner))} aria-hidden="true">
                      {initials(active.owner)}
                    </span>
                    <span className="font-medium">{active.owner}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Unassigned</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">{rangeLabel(active)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">{durationText(active)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Progress</span>
                <span className="flex items-center gap-1 font-medium tabular-nums">
                  {Math.max(0, Math.min(100, active.progress ?? 0))}%
                  {Math.max(0, Math.min(100, active.progress ?? 0)) >= 100 ? <Check className="size-3 text-emerald-500" aria-hidden="true" /> : null}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${active.title} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.max(0, Math.min(100, active.progress ?? 0))}
                className="h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <motion.div
                  className={cn("h-full rounded-full", ACCENTS[active.accent ?? "sky"].dot)}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${Math.max(0, Math.min(100, active.progress ?? 0))}%` }}
                  transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 150, damping: 24 }}
                />
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <p className="sr-only" aria-live="polite">
        {active ? `${active.title}, ${rangeLabel(active)}, ${Math.max(0, Math.min(100, active.progress ?? 0))}% complete.` : ""}
      </p>
    </div>
  );
}

export default ProjectTimeline;
