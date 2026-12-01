"use client";

import { motion } from "motion/react";

import { ease } from "../motion";
import { Button } from "../ui/Button";
import { rupees as formatRupees } from "./format";
import type { BreakdownRow } from "./types";

const HEAD = ["Service", "Quantity", "% of spend", "Spend"];
const SKELETON_ROWS = 6;

/** "Service · Quantity · % of spend · Spend", as the reference's table; grey bars while it loads. */
export function UsageBreakdown({ rows, total, loading }: { rows: BreakdownRow[]; total: number; loading: boolean }) {
  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-rf-line bg-rf-card">
      <div className="rf-scroll overflow-x-auto">
        <table className="w-full min-w-[35rem] text-left text-[0.8125rem]">
          <thead>
            <tr>
              {HEAD.map((h, i) => (
                <th key={h} className={`px-4 py-3.5 text-[0.7813rem] font-normal text-rf-muted ${i === 0 ? "w-[36%]" : i === 1 ? "w-[31%]" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: SKELETON_ROWS }, (_, r) => (
                  <tr key={r} className="border-t border-rf-line">
                    {[72, 72, 40, 16].map((w, c) => (
                      <td key={c} className="px-4 py-3.5">
                        <span className="block h-[1.375rem] animate-rf-shimmer rounded-full bg-rf-pill" style={{ width: `${w}%` }} />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row, i) => {
                  const share = total > 0 ? (row.spendPaise / total) * 100 : 0;
                  return (
                    <motion.tr
                      key={row.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ ...ease.soft, delay: i * 0.04 }}
                      className="border-t border-rf-line transition-colors hover:bg-rf-tile/60"
                    >
                      <td className="px-4 py-3.5">
                        <p className="text-rf-ink">{row.service}</p>
                        <p className="text-[0.7188rem] text-rf-muted">{row.unit}</p>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums text-rf-ink-2">{row.quantity}</td>
                      <td className="px-4 py-3.5">
                        <span className="flex items-center gap-2.5">
                          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-rf-pill">
                            <motion.span
                              className="block h-full origin-left rounded-full bg-rf-brand"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: share / 100 }}
                              transition={{ ...ease.soft, duration: 0.6, delay: 0.1 + i * 0.04 }}
                            />
                          </span>
                          <span className="tabular-nums text-rf-ink-2">{share.toFixed(share >= 10 || share === 0 ? 0 : 1)}%</span>
                        </span>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums text-rf-ink">{formatRupees(row.spendPaise)}</td>
                    </motion.tr>
                  );
                })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The reference's empty state: a faint bar chart, a title, one line, Reset filters and Refresh. */
export function UsageEmpty({ onReset, onRefresh }: { onReset: () => void; onRefresh: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...ease.soft, duration: 0.32 }} className="flex flex-col items-center pt-20 text-center">
      <span aria-hidden className="relative flex h-[4.375rem] w-[5.25rem] items-end justify-center gap-[0.4375rem] pb-1">
        <span className="absolute inset-x-0 top-[1.125rem] border-t border-dashed border-rf-line-strong" />
        <span className="h-[4.125rem] w-[0.625rem] rounded-[0.1875rem] bg-rf-line-strong" />
        <span className="h-[1.875rem] w-[0.625rem] rounded-[0.1875rem] bg-rf-pill" />
        <span className="h-[2.75rem] w-[0.625rem] rounded-[0.1875rem] bg-rf-pill" />
        <span className="h-[0.875rem] w-[0.625rem] rounded-[0.1875rem] bg-rf-pill" />
      </span>
      <h3 className="mt-12 text-[1.125rem] font-medium tracking-[-0.01em] text-rf-ink">No usage in this period</h3>
      <p className="mt-2 text-[0.875rem] text-rf-ink-2">Try a wider date range. Only reported usage appears here.</p>
      <div className="mt-6 flex gap-2">
        <Button variant="outline" size="lg" onClick={onReset}>
          Reset filters
        </Button>
        <Button size="lg" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
    </motion.div>
  );
}
