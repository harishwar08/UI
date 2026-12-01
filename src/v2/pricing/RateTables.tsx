"use client";

import { Info } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";
import { LineTabs } from "../ui/PillTabs";
import { Tooltip } from "../ui/Tooltip";
import { RATE_COLUMNS, RATE_TABS, type RateSection, type RateTab } from "./data";

function RateTable({ section }: { section: RateSection }) {
  return (
    <section className="mt-7">
      <h3 className="text-[1.0625rem] font-medium tracking-[-0.01em] text-rf-ink">{section.title}</h3>
      <div className="mt-3 overflow-hidden rounded-xl border border-rf-line bg-rf-card">
        <div className="rf-scroll overflow-x-auto">
          <table className="w-full min-w-[40rem] table-fixed text-left text-[0.8438rem]">
            <thead>
              <tr>
                <th className="w-[28%] px-4 py-4 text-[0.8125rem] font-normal text-rf-ink-2">Service</th>
                {RATE_COLUMNS.map((c) => (
                  <th key={c} className="px-4 py-4 text-[0.8125rem] font-normal text-rf-ink-2">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.rows.map((row) => (
                <tr key={row.service} className="border-t border-rf-line">
                  <td className="px-4 py-4">
                    <p className="text-rf-ink">{row.service}</p>
                    <p className="mt-0.5 text-[0.7813rem] text-rf-muted">{row.unit}</p>
                  </td>
                  {RATE_COLUMNS.map((c) => (
                    <td key={c} className="px-4 py-4 tabular-nums text-rf-ink">
                      {row.price}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/** "Pay-per-use rates": product tabs with an underline that slides, then each product's rate tables. */
export function RateTables({ voiceAgents }: { voiceAgents: RateSection[] }) {
  const [tab, setTab] = useState<RateTab>("voice-agents");
  return (
    <section className="mt-6">
      <h2 className="flex items-center gap-1.5 text-[1.0625rem] font-medium tracking-[-0.01em] text-rf-ink">
        Pay-per-use rates
        <Tooltip label="Charged from your credits as you use them" side="bottom">
          <Info className="size-3.5 text-rf-muted" />
        </Tooltip>
      </h2>
      <LineTabs tabs={[...RATE_TABS]} value={tab} onChange={setTab} className="mt-3 w-fit gap-6 [&>button]:px-2.5 [&>button]:text-[0.8438rem]" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast}>
          {tab === "voice-agents" ? (
            voiceAgents.map((section) => <RateTable key={section.title} section={section} />)
          ) : (
            <p className="py-12 text-center text-[0.8438rem] text-rf-muted">No pay-per-use rates for this product yet.</p>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
