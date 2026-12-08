"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * The share of chats the AI answered without you, day by day, as an example site fills its gaps.
 * Pick any day and it becomes the baseline: above it prints blue, below it red, and the sentence
 * reads the change from there. Hover reads any other day against it. Arrow keys move the baseline.
 */

type Day = { label: string; value: number };

const H = 300;
const TOP = 24;
const AXIS = 30;
const START = new Date(Date.UTC(2026, 10, 2)); // Nov 2

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const DAYS: Day[] = (() => {
  const random = seeded(5);
  return Array.from({ length: 36 }, (_, d) => {
    // Level for the first days; a launch week brings questions no article covers yet (the dip);
    // then the AI's list of gaps becomes articles, and the share climbs past where it started.
    const climb = d > 13 ? 25 * ((d - 13) / 22) ** 0.8 : 0;
    const dip = -16 * Math.exp(-(((d - 9) / 2.6) ** 2));
    const value = Math.min(96, 66 + climb + dip + (random() - 0.5) * 3);
    const date = new Date(START.getTime() + d * 86400000);
    return { label: date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }), value: Math.round(value) };
  });
})();

/** What happened on this example site, written into the chart. */
const NOTES = [
  { at: 9, text: "Launch week: new questions", below: true },
  { at: 22, text: "Gaps written up as articles", below: false },
];

/** A smooth line through the points that never overshoots them (monotone cubic). */
function smooth(xs: number[], ys: number[]) {
  const n = xs.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = [slope[0], ...slope.slice(1).map((s, i) => (s * slope[i] <= 0 ? 0 : (s + slope[i]) / 2)), slope[n - 2]];
  let d = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    d += `C${xs[i] + h},${ys[i] + m[i] * h} ${xs[i + 1] - h},${ys[i + 1] - m[i + 1] * h} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return d;
}

/** Glides a number to its target with the page's easing, a frame at a time. */
function useGlide(target: number, ms = 450) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const begin = from.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      const id = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) ** 3;
      from.current = begin + (target - begin) * eased;
      setValue(from.current);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

export function AnswerTrend() {
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const last = DAYS.length - 1;
  const [from, setFrom] = useState(4);
  const [hover, setHover] = useState<number | null>(null);
  const seatI = useGlide(from);
  const seatV = useGlide(DAYS[from].value);

  const values = DAYS.map((d) => d.value);
  const low = Math.min(...values) - 10;
  const high = Math.max(...values) + 4;
  const X = (i: number) => (i / last) * width;
  const Y = (v: number) => TOP + (1 - (v - low) / (high - low)) * (H - TOP - AXIS);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const line = useMemo(() => (width ? smooth(DAYS.map((_, i) => X(i)), values.map(Y)) : ""), [width]);

  const sx = X(seatI);
  const level = Y(seatV);
  const end = hover !== null && hover !== from ? hover : last;
  const gain = DAYS[end].value - DAYS[from].value;
  const back = end < from;
  const ticks = DAYS.map((d, i) => ({ ...d, i })).filter((_, i) => i % 7 === 0);

  const pick = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * last);
  };

  return (
    <div>
      {/* Two short lines, each date kept whole: the change, then what it means. */}
      <p className="mx-auto max-w-2xl text-center text-[1.375rem] leading-snug tracking-[-0.03em] sm:text-[1.75rem]" aria-live="polite">
        {back ? (
          <>
            <span className="block">
              <Day label={DAYS[end].label} /> was{" "}
              <span className={gain <= 0 ? "text-danger" : "text-primary-text"}>
                {Math.abs(gain)} points {gain <= 0 ? "lower" : "higher"}.
              </span>
            </span>
            <span className="block text-[var(--ink-quiet)]">
              Than <Day label={DAYS[from].label} />, when {DAYS[from].value}% were answered without you.
            </span>
          </>
        ) : (
          <>
            <span className="block">
              Since <Day label={DAYS[from].label} />,{" "}
              <span className={gain < 0 ? "text-danger" : "text-primary-text"}>
                {gain === 0 ? "level" : `${gain > 0 ? "up" : "down"} ${Math.abs(gain)} points`}.
              </span>
            </span>
            <span className="block text-[var(--ink-quiet)]">
              {DAYS[end].value}% answered without you by <Day label={DAYS[end].label} />.
            </span>
          </>
        )}
      </p>

      <div
        ref={box}
        tabIndex={0}
        role="img"
        aria-label={`Chats answered without you, ${DAYS[0].label} to ${DAYS[last].label}: from ${DAYS[0].value}% to ${DAYS[last].value}%. Baseline ${DAYS[from].label}; arrow keys move it.`}
        onPointerMove={(e) => setHover(pick(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => setFrom(pick(e.clientX))}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setFrom((f) => Math.max(0, f - 1));
          if (e.key === "ArrowRight") setFrom((f) => Math.min(last, f + 1));
        }}
        className="relative mt-10 cursor-crosshair rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height: H }}
      >
        {width > 0 && (
          <svg width={width} height={H} className="block overflow-visible">
            <defs>
              <Stipple id={`${id}up`} color="var(--primary)" />
              <Stipple id={`${id}down`} color="var(--danger)" />
              <clipPath id={`${id}above`}>
                <rect x={sx} y={0} width={Math.max(0, width - sx)} height={level} />
              </clipPath>
              <clipPath id={`${id}below`}>
                <rect x={sx} y={level} width={Math.max(0, width - sx)} height={H} />
              </clipPath>
              {/* Dots print strongest at the line and fade into the baseline */}
              <linearGradient id={`${id}fadeUp`} gradientUnits="userSpaceOnUse" x1={0} y1={TOP} x2={0} y2={level}>
                <stop offset="0" stopColor="#fff" />
                <stop offset="1" stopColor="#fff" stopOpacity={0.3} />
              </linearGradient>
              <linearGradient id={`${id}fadeDown`} gradientUnits="userSpaceOnUse" x1={0} y1={level} x2={0} y2={H - AXIS}>
                <stop offset="0" stopColor="#fff" stopOpacity={0.3} />
                <stop offset="1" stopColor="#fff" />
              </linearGradient>
              <mask id={`${id}maskUp`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={H}>
                <rect width={width} height={H} fill={`url(#${id}fadeUp)`} />
              </mask>
              <mask id={`${id}maskDown`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={H}>
                <rect width={width} height={H} fill={`url(#${id}fadeDown)`} />
              </mask>
              <clipPath id={`${id}after`}>
                <rect x={sx} y={0} width={Math.max(0, width - sx)} height={H} />
              </clipPath>
            </defs>

            {/* The change from the baseline, printed in dots */}
            <path d={`${line} L${width},${level} L0,${level} Z`} fill={`url(#${id}up)`} clipPath={`url(#${id}above)`} mask={`url(#${id}maskUp)`} />
            <path d={`${line} L${width},${level} L0,${level} Z`} fill={`url(#${id}down)`} clipPath={`url(#${id}below)`} mask={`url(#${id}maskDown)`} />

            {/* Axis */}
            <line x1={0} x2={width} y1={H - AXIS} y2={H - AXIS} stroke="var(--border)" />
            {ticks.map((t) => (
              <text
                key={t.i}
                x={X(t.i)}
                y={H - 8}
                textAnchor={t.i === 0 ? "start" : "middle"}
                className="fill-[var(--muted-foreground)] font-mono text-[10px] tracking-[0.06em] uppercase"
              >
                {t.label}
              </text>
            ))}

            {/* The line: quiet before the baseline, ink after it */}
            <path d={line} fill="none" stroke="var(--border)" strokeWidth={1.5} />
            <path d={line} fill="none" stroke="var(--foreground)" strokeWidth={2} strokeLinecap="round" clipPath={`url(#${id}after)`} />

            {/* The baseline */}
            <line x1={sx} x2={width} y1={level} y2={level} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="2 3" />
            <line x1={sx} x2={sx} y1={level} y2={H - AXIS} stroke="var(--foreground)" strokeOpacity={0.25} />
            <circle cx={sx} cy={level} r={4.5} fill="var(--surface)" stroke="var(--foreground)" strokeWidth={1.5} />

            {/* What happened */}
            {width >= 520 && NOTES.map((n) => (
              <text
                key={n.at}
                x={X(n.at)}
                y={Y(DAYS[n.at].value) + (n.below ? 22 : -14)}
                textAnchor="middle"
                className="pointer-events-none fill-[var(--muted-foreground)] font-mono text-[10px] tracking-[0.04em] uppercase"
              >
                {n.text}
              </text>
            ))}

            {/* Reading */}
            {hover !== null && hover !== from && (
              <>
                <line x1={X(hover)} x2={X(hover)} y1={TOP} y2={H - AXIS} stroke="var(--foreground)" strokeOpacity={0.12} />
                <circle cx={X(hover)} cy={Y(DAYS[hover].value)} r={4} fill="var(--foreground)" stroke="var(--surface)" strokeWidth={2} />
              </>
            )}
          </svg>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">An example site. Click any day to read the change from there.</p>
    </div>
  );
}

/** An even halftone: fine dots on a 4px grid, over a faint wash of the same colour. */
function Stipple({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse">
      <rect width={4} height={4} fill={color} fillOpacity={0.08} />
      <circle cx={2} cy={2} r={0.95} fill={color} fillOpacity={0.9} />
    </pattern>
  );
}

/** A date that never breaks across lines. */
function Day({ label }: { label: string }) {
  return <span className="whitespace-nowrap">{label}</span>;
}
