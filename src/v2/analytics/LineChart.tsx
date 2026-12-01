"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";

import { ease } from "../motion";
import type { Point } from "./metrics";

const W = 1000;
const H = 260;
const PAD_TOP = 18;
const PAD_BOTTOM = 8;

/** A smooth curve through the points (Catmull-Rom turned into cubic Béziers). */
function smoothPath(pts: Array<[number, number]>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M0,${pts[0]![1]} L${W},${pts[0]![1]}`;
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${Math.min(H - PAD_BOTTOM, c1[1]!)} ${c2[0]},${Math.min(H - PAD_BOTTOM, c2[1]!)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** The grey wave the reference draws behind "No data available". */
const PLACEHOLDER = smoothPath(
  [0.35, 0.68, 0.6, 0.26, 0.48, 0.72, 0.2, 0.5, 0.62, 0.38, 0.6, 0.48, 0.08].map((y, i, all) => [(i / (all.length - 1)) * W, 30 + y * 190]),
);

/**
 * The Overview chart: the selected KPI over time as a smooth line that draws itself in, with a
 * soft RepeatFree-blue fill. Hovering a bucket shows a guide line, a dot and the value.
 */
export function LineChart({ points, format, metricLabel }: { points: Point[]; format: (v: number) => string; metricLabel: string }) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const hasData = points.some((p) => p.count > 0);

  if (!hasData) {
    return (
      <div className="relative h-[16.25rem] w-full">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          <motion.path
            d={PLACEHOLDER}
            fill="none"
            stroke="#d4d4cf"
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <p className="absolute inset-0 flex items-center justify-center pt-12 text-[0.8125rem] text-rf-muted">No data available</p>
      </div>
    );
  }

  const max = Math.max(...points.map((p) => p.value), 1) * 1.15;
  const step = points.length > 1 ? W / (points.length - 1) : W;
  const coords: Array<[number, number]> = points.map((p, i) => [points.length > 1 ? i * step : W / 2, PAD_TOP + (1 - p.value / max) * (H - PAD_TOP - PAD_BOTTOM)]);
  const line = smoothPath(coords);
  const area = `${line} L${W},${H} L0,${H} Z`;
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const active = hover === null ? null : points[hover];
  const activeAt = hover === null ? null : coords[hover];

  return (
    <div className="w-full">
      <div
        className="relative h-[16.25rem] w-full"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - box.left) / box.width) * W;
          setHover(Math.min(points.length - 1, Math.max(0, Math.round(x / step))));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" role="img" aria-label={`${metricLabel} over time`}>
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-rf-brand)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--color-rf-brand)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={0} x2={W} y1={PAD_TOP + f * (H - PAD_TOP)} y2={PAD_TOP + f * (H - PAD_TOP)} stroke="#efefeb" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <motion.path key={`a-${line}`} d={area} fill={`url(#${gradientId})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.35 }} />
          <motion.path
            key={line}
            d={line}
            fill="none"
            stroke="var(--color-rf-brand)"
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
          {activeAt && <line x1={activeAt[0]} x2={activeAt[0]} y1={0} y2={H} stroke="#dcdcd6" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        </svg>
        <AnimatePresence>
          {active && activeAt && (
            <motion.div
              key="tip"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={ease.fast}
              className="pointer-events-none absolute z-10"
              style={{ left: `${(activeAt[0] / W) * 100}%`, top: `${(activeAt[1] / H) * 100}%` }}
            >
              <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-rf-brand shadow-[0_0_0_3px_rgb(29_79_216/0.18)]" />
              <div className={`absolute -top-3 w-max -translate-y-full rounded-xl bg-rf-ink px-2.5 py-1.5 text-white shadow-rf-pop ${activeAt[0] > W * 0.8 ? "right-2" : "left-2"}`}>
                <p className="text-[0.6875rem] text-white/60">{active.label}</p>
                <p className="text-[0.8125rem] font-medium tabular-nums">
                  {format(active.value)} <span className="text-[0.6875rem] font-normal text-white/60">{metricLabel.toLowerCase()}</span>
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="relative mt-2 h-4 text-[0.6875rem] text-rf-subtle">
        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <span key={p.key} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0" style={{ left: `${((coords[i]![0]) / W) * 100}%` }}>
              {p.label}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
