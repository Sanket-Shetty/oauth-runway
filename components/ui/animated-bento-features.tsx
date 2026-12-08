"use client";

/**
 * Animated bento feature grid (shadcn-style component, integrated from the reference).
 * Changes from the original: uses the shared `cn` helper, and adds two optional props
 * (`formatGauge`, `coinGlyphs`) so the gauge badge and the floating tokens can carry
 * this app's meaning instead of finance copy. Colors come from shadcn tokens, so the
 * grid follows the light/dark theme.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

export type BentoFeatureKey = "connect" | "performance" | "action" | "assets" | "flow";

export interface BentoFeatureCopy {
  title: string;
  description: string;
}

export interface BentoFeaturesProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  /** Section headline */
  heading?: React.ReactNode;
  /** Override the copy of any card */
  features?: Partial<Record<BentoFeatureKey, BentoFeatureCopy>>;
  /** Accent color used by every illustration (any CSS color) */
  accent?: string;
  /** Your mark, shown on the highlighted tiles (defaults to a simple glyph) */
  logo?: React.ReactNode;
  /** Label next to the pulsing dot on the gauge card */
  liveLabel?: string;
  /** Label of the button on the action card */
  actionLabel?: string;
  /** Five chip labels on the flow card */
  flowLabels?: [string, string, string, string, string];
  /** Font stack for the headline and card titles */
  fontFamily?: string;
  /** Text of the badge on the gauge card, from the gauge value (0–1) */
  formatGauge?: (value: number) => string;
  /** Six single-character glyphs for the floating tokens on the box card */
  coinGlyphs?: [string, string, string, string, string, string];
}

const DEFAULT_COPY: Record<BentoFeatureKey, BentoFeatureCopy> = {
  connect: {
    title: "Every account, connected",
    description: "Brokers, exchanges, funds and property. Link them once and see it all together.",
  },
  performance: {
    title: "Performance that's honest",
    description: "Returns after fees and taxes, updated live. No rounding up.",
  },
  action: {
    title: "Tax time in one click",
    description: "Export a clean report and skip the spreadsheets and the shoebox of receipts.",
  },
  assets: {
    title: "All your assets, unboxed",
    description: "Stocks, ETFs, cash and digital assets, side by side in a single portfolio.",
  },
  flow: {
    title: "Runs while you're busy",
    description: "Trades, prices and payouts sync on their own, so your numbers are always current.",
  },
};

const mix = (pct: number, other: string) => `color-mix(in srgb, var(--bf-accent) ${pct}%, ${other})`;

const STYLES = `
@keyframes bf-ping { 0% { transform: scale(1); opacity: .6 } 75%, 100% { transform: scale(2.4); opacity: 0 } }
@keyframes bf-halo { 0%, 100% { transform: scale(1); opacity: 1 } 50% { transform: scale(1.09); opacity: .55 } }
@keyframes bf-float { 0%, 100% { transform: translateY(0) rotate(var(--bf-r, 0deg)) } 50% { transform: translateY(-7px) rotate(calc(var(--bf-r, 0deg) + 5deg)) } }
@keyframes bf-dash { from { stroke-dashoffset: 116 } to { stroke-dashoffset: 0 } }
@keyframes bf-breathe { 0%, 100% { transform: scale(1); opacity: 1 } 50% { transform: scale(1.06); opacity: .8 } }
@keyframes bf-cursor {
  0% { transform: translate(124px, 86px); opacity: 0 }
  10% { opacity: 1 }
  38%, 42% { transform: translate(50px, 9px) scale(1) }
  46% { transform: translate(50px, 9px) scale(.84) }
  52%, 68% { transform: translate(50px, 9px) scale(1); opacity: 1 }
  100% { transform: translate(130px, 78px); opacity: 0 }
}
@keyframes bf-press { 0%, 43% { transform: scale(1) } 47% { transform: scale(.95) } 57%, 100% { transform: scale(1) } }
@keyframes bf-ripple { 0%, 45% { transform: scale(1); opacity: 0 } 47% { opacity: .6 } 72%, 100% { transform: scale(1.32, 1.85); opacity: 0 } }
.bf-root [data-bf-anim] { animation-play-state: paused; }
.bf-root[data-inview="true"] [data-bf-anim] { animation-play-state: running; }
.bf-origin { transform-box: fill-box; transform-origin: center; }
@media (prefers-reduced-motion: reduce) {
  .bf-root [data-bf-anim] { animation: none !important; }
  .bf-root [data-bf-enter] { transition: none !important; }
}
`;

function DefaultLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-[52%] w-[52%]" aria-hidden>
      <g fill={mix(28, "#03130a")}>
        <rect x="3.5" y="13" width="4.4" height="7.5" rx="2.2" />
        <rect x="9.8" y="8.5" width="4.4" height="12" rx="2.2" />
        <rect x="16.1" y="3.5" width="4.4" height="17" rx="2.2" />
      </g>
    </svg>
  );
}

function AccentTile({ size, radius, children }: { size: number; radius: number; children: React.ReactNode }) {
  return (
    <div
      className="relative flex items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(150deg, ${mix(72, "#fff")}, var(--bf-accent) 55%, ${mix(88, "#000")})`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,.55), inset 0 -2px 6px ${mix(60, "#000")}, 0 10px 24px -8px ${mix(70, "transparent")}`,
      }}
    >
      {children}
    </div>
  );
}

/* ------------------------------- 1 · connected accounts ------------------------------- */

const APP_GLYPHS: React.ReactNode[] = [
  <svg key="a" viewBox="0 0 28 28" className="h-7 w-7">
    <path d="M14 5 23 21H5z" fill="none" stroke="#fb923c" strokeWidth="2.6" strokeLinejoin="round" />
  </svg>,
  <svg key="b" viewBox="0 0 28 28" className="h-7 w-7">
    <circle cx="11" cy="14" r="6.5" fill="#a78bfa" />
    <circle cx="17" cy="14" r="6.5" fill="#f472b6" fillOpacity=".85" />
  </svg>,
  <svg key="c" viewBox="0 0 28 28" className="h-7 w-7">
    <path d="M4 17c3.5-9 6.5-9 10 0s6.5 9 10 0" fill="none" stroke="#38bdf8" strokeWidth="2.8" strokeLinecap="round" />
  </svg>,
  <svg key="d" viewBox="0 0 28 28" className="h-7 w-7">
    <circle cx="14" cy="14" r="8.5" fill="none" stroke="#fbbf24" strokeWidth="2.4" />
    <circle cx="14" cy="14" r="3.4" fill="#fbbf24" />
  </svg>,
  <svg key="e" viewBox="0 0 28 28" className="h-7 w-7">
    <path d="M14 5v18M5 14h18" stroke="#2dd4bf" strokeWidth="3.2" strokeLinecap="round" />
  </svg>,
  <svg key="f" viewBox="0 0 28 28" className="h-7 w-7">
    <rect x="6" y="6" width="7" height="7" rx="2" fill="#f87171" />
    <rect x="15" y="6" width="7" height="7" rx="2" fill="#f87171" fillOpacity=".55" />
    <rect x="6" y="15" width="7" height="7" rx="2" fill="#f87171" fillOpacity=".55" />
    <rect x="15" y="15" width="7" height="7" rx="2" fill="#f87171" />
  </svg>,
];

const TILE = 52;
const STEP = 92;

function ConnectArt({ logo }: { logo: React.ReactNode }) {
  const n = APP_GLYPHS.length;
  const keyframes = React.useMemo(() => {
    let kf = "";
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 100;
      const b = ((i + 0.6) / n) * 100;
      kf += `${a.toFixed(3)}%, ${b.toFixed(3)}% { transform: translateX(${-i * STEP}px); } `;
    }
    kf += `100% { transform: translateX(${-n * STEP}px); }`;
    return `@keyframes bf-track { ${kf} }`;
  }, [n]);
  const tiles = [...APP_GLYPHS, ...APP_GLYPHS, ...APP_GLYPHS, ...APP_GLYPHS];
  const mask =
    "linear-gradient(90deg, transparent 0%, #000 18%, #000 calc(50% - 68px), transparent calc(50% - 58px), transparent calc(50% + 58px), #000 calc(50% + 68px), #000 82%, transparent 100%)";

  return (
    <div className="absolute inset-0">
      <style>{keyframes}</style>
      <div className="absolute inset-0" style={{ maskImage: mask, WebkitMaskImage: mask }}>
        <div className="absolute left-1/2 top-1/2" style={{ marginLeft: -(n * STEP + TILE / 2), marginTop: -TILE / 2 }}>
          <div data-bf-anim className="flex" style={{ gap: STEP - TILE, animation: `bf-track ${n * 1.9}s cubic-bezier(.7,0,.25,1) infinite` }}>
            {tiles.map((glyph, i) => (
              <div
                key={i}
                className="flex shrink-0 items-center justify-center rounded-[15px] bg-[#1b1b1f] shadow-[0_6px_14px_-6px_rgba(0,0,0,.5),inset_0_1px_0_rgba(255,255,255,.08)] ring-1 ring-foreground/10"
                style={{ width: TILE, height: TILE }}
              >
                {glyph}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <span
          data-bf-anim
          className="absolute left-1/2 top-1/2 -ml-[66px] -mt-[66px] h-[132px] w-[132px] rounded-[36px]"
          style={{ background: mix(12, "transparent"), animation: "bf-halo 3.2s ease-in-out infinite" }}
        />
        <span
          data-bf-anim
          className="absolute left-1/2 top-1/2 -ml-[54px] -mt-[54px] h-[108px] w-[108px] rounded-[30px]"
          style={{ background: mix(22, "transparent"), animation: "bf-halo 3.2s ease-in-out .35s infinite" }}
        />
        <AccentTile size={84} radius={24}>
          {logo}
        </AccentTile>
      </div>
    </div>
  );
}

/* ----------------------------------- 2 · live gauge ----------------------------------- */

const GAUGE = { cx: 130, cy: 132, r: 92, segments: 5 };

function gaugePoint(deg: number, r: number) {
  const a = (deg * Math.PI) / 180;
  // Rounded: Node and browsers differ in the last digit of cos/sin, which breaks hydration.
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(GAUGE.cx + r * Math.cos(a)), round(GAUGE.cy + r * Math.sin(a))] as const;
}

function useTween(target: number, ms = 1000) {
  const [value, setValue] = React.useState(target);
  const current = React.useRef(target);
  React.useEffect(() => {
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min((now - start) / ms, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      current.current = from + (target - from) * eased;
      setValue(current.current);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

function GaugeArt({ value, liveLabel, format }: { value: number; liveLabel: string; format: (v: number) => string }) {
  const shown = useTween(value);
  const span = 180 / GAUGE.segments;
  const fade = "linear-gradient(to bottom, #000 62%, transparent 98%)";
  const shades = [mix(62, "#052e16"), mix(80, "#052e16"), "var(--bf-accent)", mix(82, "#fff"), mix(62, "#fff")];

  return (
    <div className="absolute inset-0">
      <div className="absolute left-5 top-4 flex items-center gap-2 text-[13px] font-medium text-foreground/80">
        <span className="relative flex h-2.5 w-2.5">
          <span data-bf-anim className="absolute inset-0 rounded-full" style={{ background: "var(--bf-accent)", animation: "bf-ping 1.8s cubic-bezier(0,0,.2,1) infinite" }} />
          <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: "var(--bf-accent)" }} />
        </span>
        {liveLabel}
      </div>
      <div
        className="absolute right-5 top-4 rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums"
        style={{ color: mix(70, "currentColor"), background: mix(14, "transparent") }}
      >
        {format(shown)}
      </div>

      <div className="absolute inset-x-0 bottom-0 flex justify-center" style={{ maskImage: fade, WebkitMaskImage: fade }}>
        <svg viewBox="0 0 260 150" className="w-[290px] max-w-[94%] text-foreground" aria-hidden>
          {shades.map((color, i) => {
            const a0 = 180 + i * span + 1.2;
            const a1 = 180 + (i + 1) * span - 1.2;
            const [x0, y0] = gaugePoint(a0, GAUGE.r);
            const [x1, y1] = gaugePoint(a1, GAUGE.r);
            const lit = value * GAUGE.segments > i + 0.15;
            return (
              <path
                key={i}
                d={`M${x0} ${y0} A${GAUGE.r} ${GAUGE.r} 0 0 1 ${x1} ${y1}`}
                fill="none"
                strokeWidth="30"
                style={{ stroke: color, opacity: lit ? 1 : 0.26, transition: "opacity .7s ease" }}
              />
            );
          })}

          <path d={`M${GAUGE.cx - 70} ${GAUGE.cy} A70 70 0 0 1 ${GAUGE.cx + 70} ${GAUGE.cy} Z`} className="fill-muted stroke-border" strokeWidth="1" />
          {Array.from({ length: 13 }, (_, i) => {
            const [x0, y0] = gaugePoint(180 + i * 15, 62);
            const [x1, y1] = gaugePoint(180 + i * 15, i % 3 === 0 ? 54 : 58);
            return (
              <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="currentColor" strokeOpacity={i % 3 === 0 ? 0.35 : 0.18} strokeWidth="1.4" strokeLinecap="round" />
            );
          })}
          <path d={`M${GAUGE.cx - 36} ${GAUGE.cy} A36 36 0 0 1 ${GAUGE.cx + 36} ${GAUGE.cy} Z`} className="fill-card stroke-border" strokeWidth="1" />

          <g transform={`translate(${GAUGE.cx} ${GAUGE.cy})`}>
            <g style={{ transform: `rotate(${-90 + value * 180}deg)`, transition: "transform 1.25s cubic-bezier(.3,1.5,.5,1)", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.28))" }}>
              <path d="M-4.5 0 L-1 -84 Q0 -87 1 -84 L4.5 0 Z" fill="currentColor" fillOpacity=".88" />
            </g>
            <circle r="9" className="fill-card" stroke="currentColor" strokeOpacity=".8" strokeWidth="3" />
          </g>
        </svg>
      </div>
    </div>
  );
}

/* ---------------------------------- 3 · one-click action ---------------------------------- */

function ActionArt({ label }: { label: string }) {
  const loop = "4.4s";
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <span
        data-bf-anim
        className="absolute h-9 w-44 translate-y-7 rounded-[100%] blur-xl"
        style={{ background: mix(48, "transparent"), animation: "bf-breathe 4.4s ease-in-out infinite" }}
      />
      <div className="relative">
        <span data-bf-anim className="absolute inset-0 rounded-full" style={{ border: "2px solid var(--bf-accent)", animation: `bf-ripple ${loop} ease-out infinite` }} />
        <div
          data-bf-anim
          className="relative inline-flex select-none items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold text-white"
          style={{
            background: `linear-gradient(180deg, ${mix(86, "#fff")}, ${mix(90, "#000")})`,
            boxShadow: `inset 0 1px 0 rgba(255,255,255,.45), inset 0 -1px 0 rgba(0,0,0,.12), 0 10px 22px -8px ${mix(85, "transparent")}`,
            textShadow: "0 1px 1px rgba(0,0,0,.18)",
            animation: `bf-press ${loop} ease-in-out infinite`,
          }}
        >
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="3.5" y="2.5" width="13" height="15" rx="2.5" />
            <path d="M7 7h6M7 10.500h6M7 14h3.5" strokeLinecap="round" />
          </svg>
          {label}
        </div>
        <svg
          data-bf-anim
          viewBox="0 0 24 24"
          className="absolute left-1/2 top-1/2 h-6 w-6"
          style={{ animation: `bf-cursor ${loop} cubic-bezier(.5,0,.2,1) infinite`, filter: "drop-shadow(0 3px 4px rgba(0,0,0,.3))", transformOrigin: "2px 2px" }}
          aria-hidden
        >
          <path d="M4 2.5 19.5 11l-6.800 1.900L10 19.800z" className="fill-foreground stroke-background" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}

/* ------------------------------------ 4 · asset box ------------------------------------ */

const COINS: Array<{ x: number; y: number; size: number; color: string; r: number; d: number }> = [
  { x: -136, y: -86, size: 40, color: "#f59e0b", r: -12, d: 4.6 },
  { x: -84, y: -138, size: 34, color: "#0ea5e9", r: 8, d: 5.4 },
  { x: -26, y: -124, size: 46, color: "accent", r: -4, d: 5 },
  { x: 36, y: -154, size: 38, color: "#ef4444", r: 10, d: 4.2 },
  { x: 88, y: -120, size: 42, color: "#8b5cf6", r: -8, d: 5.8 },
  { x: 140, y: -96, size: 34, color: "#475569", r: 14, d: 4.9 },
];
const DEFAULT_GLYPHS = ["$", "€", "%", "¥", "£", "#"];

function AssetsArt({ seen, font, glyphs }: { seen: boolean; font: string; glyphs: string[] }) {
  const shadeId = React.useId();
  const fade = "linear-gradient(to bottom, #000 70%, transparent 100%)";
  return (
    <div className="absolute inset-0" style={{ maskImage: fade, WebkitMaskImage: fade }}>
      <div data-bf-anim className="absolute inset-0" style={{ animation: "bf-breathe 6s ease-in-out infinite", transformOrigin: "50% 100%" }}>
        <span className="absolute bottom-0 left-1/2 h-[420px] w-[420px] -translate-x-1/2 translate-y-1/2 rounded-full" style={{ background: mix(20, "transparent") }} />
        <span className="absolute bottom-0 left-1/2 h-[330px] w-[330px] -translate-x-1/2 translate-y-1/2 rounded-full" style={{ background: mix(26, "transparent") }} />
        <span className="absolute bottom-0 left-1/2 h-[236px] w-[236px] -translate-x-1/2 translate-y-1/2 rounded-full bg-card" />
      </div>

      <div className="absolute bottom-0 left-1/2 z-10">
        {COINS.map((coin, i) => {
          const color = coin.color === "accent" ? "var(--bf-accent)" : coin.color;
          return (
            <div
              key={i}
              data-bf-enter
              className="absolute"
              style={{
                left: coin.x - coin.size / 2,
                top: coin.y - coin.size / 2,
                width: coin.size,
                height: coin.size,
                opacity: seen ? 1 : 0,
                transform: seen ? "translate(0, 0) scale(1)" : `translate(${-coin.x * 0.8}px, ${-coin.y - 10}px) scale(.25)`,
                transition: `transform .95s cubic-bezier(.3,1.45,.5,1) ${0.35 + i * 0.09}s, opacity .4s ease ${0.35 + i * 0.09}s`,
              }}
            >
              <div
                data-bf-anim
                className="flex h-full w-full items-center justify-center rounded-full font-bold text-white ring-[3px] ring-card"
                style={{
                  ["--bf-r" as string]: `${coin.r}deg`,
                  fontFamily: font,
                  fontSize: coin.size * 0.46,
                  background: `radial-gradient(circle at 32% 26%, color-mix(in srgb, ${color} 70%, #fff), ${color} 58%, color-mix(in srgb, ${color} 78%, #000))`,
                  boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.28), 0 8px 16px -6px rgba(0,0,0,.35)",
                  animation: `bf-float ${coin.d}s ease-in-out ${-i * 0.7}s infinite`,
                }}
              >
                {glyphs[i] ?? DEFAULT_GLYPHS[i]}
              </div>
            </div>
          );
        })}
      </div>

      <svg viewBox="0 0 240 132" className="absolute bottom-[-22px] left-1/2 z-20 w-[236px] -translate-x-1/2 text-foreground" stroke="currentColor" strokeOpacity=".14" strokeLinejoin="round" aria-hidden>
        <defs>
          <linearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".015" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".1" />
          </linearGradient>
        </defs>
        <path d="M52 30h136l10 18H42z" className="fill-card" />
        <path d="M52 30h136l10 18H42z" fill="#000" fillOpacity=".14" />
        <path d="M42 48 16 40l12-20 24 10z" className="fill-card" />
        <path d="M42 48 16 40l12-20 24 10z" fill="currentColor" fillOpacity=".04" />
        <path d="M198 48l28-14-14-20-24 16z" className="fill-card" />
        <path d="M198 48l28-14-14-20-24 16z" fill="currentColor" fillOpacity=".03" />
        <rect x="42" y="48" width="156" height="86" className="fill-card" />
        <rect x="42" y="48" width="156" height="86" fill={`url(#${shadeId})`} />
      </svg>
    </div>
  );
}

/* ------------------------------------ 5 · data flow ------------------------------------ */

const FLOW: Array<{ chip?: { x: number; y: number; w: number; color: string }; d: string; dot: [number, number] }> = [
  { chip: { x: 26, y: 50, w: 100, color: "#f59e0b" }, d: "M126 62H150Q160 62 160 72V84Q160 94 170 94H196", dot: [126, 62] },
  { chip: { x: 316, y: 26, w: 108, color: "#f97316" }, d: "M316 38H300Q290 38 290 48V78Q290 88 280 88H264", dot: [316, 38] },
  { chip: { x: 352, y: 96, w: 84, color: "#22c55e" }, d: "M352 108H264", dot: [352, 108] },
  { chip: { x: 328, y: 160, w: 86, color: "#8b5cf6" }, d: "M328 172H300Q290 172 290 162V138Q290 128 280 128H264", dot: [328, 172] },
  { chip: { x: 58, y: 150, w: 66, color: "#ef4444" }, d: "M124 162H150Q160 162 160 152V132Q160 122 170 122H196", dot: [124, 162] },
  { d: "M150 20H220Q230 20 230 30V74", dot: [150, 20] },
  { d: "M84 108H196", dot: [84, 108] },
];

function FlowArt({ labels, logo }: { labels: string[]; logo: React.ReactNode }) {
  const tileId = React.useId();
  return (
    <div className="absolute inset-0 flex items-center justify-center px-3">
      <svg viewBox="0 0 460 210" className="w-full max-w-[470px] text-foreground" aria-hidden>
        <defs>
          <linearGradient id={tileId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: mix(72, "#fff") }} />
            <stop offset=".55" style={{ stopColor: "var(--bf-accent)" }} />
            <stop offset="1" style={{ stopColor: mix(88, "#000") }} />
          </linearGradient>
        </defs>

        {FLOW.map((item, i) => (
          <g key={i}>
            <path d={item.d} fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="1.5" strokeLinecap="round" />
            <path
              data-bf-anim
              d={item.d}
              fill="none"
              pathLength={100}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="11 100"
              style={{ stroke: "var(--bf-accent)", animation: `bf-dash ${2.6 + (i % 3) * 0.5}s linear ${-i * 0.55}s infinite` }}
            />
            <circle cx={item.dot[0]} cy={item.dot[1]} r="3" className="fill-card" stroke="currentColor" strokeOpacity=".3" strokeWidth="1.5" />
          </g>
        ))}

        {FLOW.map((item, i) =>
          item.chip ? (
            <g key={`chip-${i}`}>
              <rect x={item.chip.x} y={item.chip.y} width={item.chip.w} height="24" rx="12" className="fill-card" />
              <rect x={item.chip.x} y={item.chip.y} width={item.chip.w} height="24" rx="12" fill={item.chip.color} fillOpacity=".16" />
              <text
                x={item.chip.x + item.chip.w / 2}
                y={item.chip.y + 12.5}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="11.5"
                fontWeight="500"
                style={{ fill: `color-mix(in srgb, ${item.chip.color} 76%, currentColor)` }}
              >
                {labels[i]}
              </text>
            </g>
          ) : null,
        )}

        <rect data-bf-anim x="184" y="62" width="92" height="92" rx="26" className="bf-origin" style={{ fill: mix(18, "transparent"), animation: "bf-halo 3.2s ease-in-out infinite" }} />
        <rect x="196" y="74" width="68" height="68" rx="19" fill={`url(#${tileId})`} />
        <rect x="196.5" y="74.5" width="67" height="67" rx="18.5" fill="none" stroke="#fff" strokeOpacity=".4" />
        <foreignObject x="196" y="74" width="68" height="68">
          <div className="flex h-full w-full items-center justify-center">{logo}</div>
        </foreignObject>
      </svg>
    </div>
  );
}

/* -------------------------------------- component -------------------------------------- */

const GAUGE_SEQUENCE = [0.74, 0.52, 0.88, 0.63];

export function BentoFeatures({
  heading = (
    <>
      One home for everything
      <br />
      you invest in
    </>
  ),
  features,
  accent = "#22c55e",
  logo,
  liveLabel = "Live tracking",
  actionLabel = "Export report",
  flowLabels = ["Transactions", "Performance", "Payouts", "Holdings", "Prices"],
  fontFamily = '"Samsung Sharp Sans", "SamsungSharpSans", "Outfit", "Lexend", ui-sans-serif, system-ui, sans-serif',
  formatGauge = (v) => `+${(v * 18).toFixed(1)}%`,
  coinGlyphs,
  className,
  style,
  ...props
}: BentoFeaturesProps) {
  const ref = React.useRef<HTMLElement>(null);
  const [inView, setInView] = React.useState(false);
  const [seen, setSeen] = React.useState(false);
  const [gauge, setGauge] = React.useState(0.12);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    if (!inView) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let i = 0;
    const first = window.setTimeout(() => setGauge(GAUGE_SEQUENCE[0]), 350);
    if (still) return () => window.clearTimeout(first);
    const id = window.setInterval(() => {
      i = (i + 1) % GAUGE_SEQUENCE.length;
      setGauge(GAUGE_SEQUENCE[i]);
    }, 2700);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [inView]);

  const copy = { ...DEFAULT_COPY, ...features };
  const mark = logo ?? <DefaultLogo />;

  const enter = (index: number): React.HTMLAttributes<HTMLElement> & { "data-bf-enter": true } => ({
    "data-bf-enter": true,
    style: {
      opacity: seen ? 1 : 0,
      transform: seen ? "none" : "translateY(18px)",
      filter: seen ? "none" : "blur(6px)",
      transition: `opacity .7s ease ${index * 0.08}s, transform .8s cubic-bezier(.2,.7,.2,1) ${index * 0.08}s, filter .7s ease ${index * 0.08}s`,
    },
  });

  const cards: Array<{ key: BentoFeatureKey; wide: boolean; art: React.ReactNode }> = [
    { key: "connect", wide: false, art: <ConnectArt logo={mark} /> },
    { key: "performance", wide: false, art: <GaugeArt value={gauge} liveLabel={liveLabel} format={formatGauge} /> },
    { key: "action", wide: false, art: <ActionArt label={actionLabel} /> },
    { key: "assets", wide: true, art: <AssetsArt seen={seen} font={fontFamily} glyphs={coinGlyphs ?? DEFAULT_GLYPHS} /> },
    { key: "flow", wide: true, art: <FlowArt labels={flowLabels} logo={mark} /> },
  ];

  return (
    <section
      ref={ref}
      data-inview={inView}
      className={cn("bf-root relative w-full bg-background px-4 py-12 text-foreground sm:px-6 sm:py-16", className)}
      style={{ ["--bf-accent" as string]: accent, ...style }}
      {...props}
    >
      <style>{STYLES}</style>
      <div className="mx-auto max-w-[1040px] rounded-[2.25rem] border border-border/70 bg-muted/50 px-4 pb-4 pt-10 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] sm:px-9 sm:pb-9 sm:pt-14">
        <h2
          {...enter(0)}
          className="mx-auto max-w-2xl text-balance text-center text-[2rem] font-medium leading-[1.08] tracking-[-0.02em] sm:text-[2.75rem]"
          style={{ ...enter(0).style, fontFamily }}
        >
          {heading}
        </h2>

        <div className="mt-9 grid grid-cols-1 gap-3.5 sm:mt-12 md:grid-cols-6 md:gap-4">
          {cards.map((card, i) => (
            <article
              key={card.key}
              {...enter(i + 1)}
              className={cn(
                "group relative flex flex-col overflow-hidden rounded-[1.75rem] border border-border bg-card text-card-foreground",
                "shadow-[0_1px_2px_rgba(0,0,0,.04),0_12px_28px_-18px_rgba(0,0,0,.18)] hover:shadow-[0_1px_2px_rgba(0,0,0,.05),0_22px_44px_-20px_rgba(0,0,0,.28)]",
                card.wide ? "md:col-span-3" : "md:col-span-2",
              )}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/[0.05]"
                style={{ background: "linear-gradient(180deg, rgba(255,255,255,.045), transparent 34%)" }}
              />
              <div className={cn("relative w-full overflow-hidden", card.wide ? "h-[214px]" : "h-[204px]")}>{card.art}</div>
              <div className="relative px-6 pb-6 pt-1">
                <h3 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]" style={{ fontFamily }}>
                  {copy[card.key].title}
                </h3>
                <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted-foreground">{copy[card.key].description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default BentoFeatures;
