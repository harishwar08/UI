"use client";

import { ArrowUpRight, ChevronDown, Pencil, Phone, PhoneOff, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { TEMPLATE_FILTERS, TEMPLATES, type AgentTemplate, type TemplateCategory } from "../data/templates";
import { ease } from "../motion";
import { IconTile } from "../ui/Avatar";
import { Button, ButtonLink } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { LineTabs, PillTabs } from "../ui/PillTabs";
import { VoiceBars } from "../ui/VoiceBars";

const FIRST_ROWS = 6;

/** The template preview: try the agent on the left, read about it on the right. */
function TemplateDialog({ template, onClose }: { template: AgentTemplate | null; onClose: () => void }) {
  const [tab, setTab] = useState<"about" | "config">("about");
  const [calling, setCalling] = useState(false);
  const close = () => {
    setCalling(false);
    setTab("about");
    onClose();
  };

  return (
    <Dialog open={!!template} onClose={close} width="max-w-[47.5rem]" hideClose className="overflow-hidden">
      {template && (
        <div className="-mx-5 -mb-4 -mt-3 grid min-h-[23.75rem] grid-cols-[1fr_1.1fr]">
          <div className="flex flex-col border-r border-rf-line p-5">
            <p className="text-[0.8125rem] font-medium">Test agent</p>
            <div className="flex flex-1 flex-col items-center justify-center gap-4">
              <VoiceBars active={calling} />
              <p className="text-[0.7813rem] text-rf-muted">{calling ? "Listening… say hello" : "Start a call to test the agent"}</p>
            </div>
            <div className="flex justify-center">
              <Button
                variant={calling ? "danger" : "secondary"}
                icon={calling ? <PhoneOff className="size-3.5" /> : <Phone className="size-3.5" />}
                onClick={() => setCalling((c) => !c)}
              >
                {calling ? "End call" : "Call agent"}
              </Button>
            </div>
          </div>
          <div className="relative p-5">
            <button type="button" aria-label="Close" onClick={close} className="absolute right-3 top-3 rounded-full p-1.5 text-rf-muted hover:bg-rf-pill hover:text-rf-ink">
              <span aria-hidden className="block text-[0.9375rem] leading-none">✕</span>
            </button>
            <IconTile icon={template.icon} tint={template.tint} />
            <h2 className="mt-3 text-[1rem] font-semibold tracking-[-0.01em]">{template.name}</h2>
            <p className="mt-0.5 text-[0.75rem] text-rf-muted">Made by RepeatFree · {template.calls} completed</p>
            <div className="mt-4 flex gap-2">
              <ButtonLink href={`/dashboard/agents/new?template=${template.id}`} icon={<Pencil className="size-3.5" />} className="flex-1">
                Edit agent
              </ButtonLink>
              <ButtonLink href={`/dashboard/agents/new?template=${template.id}&ai=1`} variant="secondary" icon={<Sparkles className="size-3.5" />} className="flex-1">
                Customise with AI
              </ButtonLink>
            </div>
            <LineTabs
              className="mt-5"
              tabs={[
                { value: "about", label: "About" },
                { value: "config", label: "Configurations" },
              ]}
              value={tab}
              onChange={setTab}
            />
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast} className="mt-3 text-[0.7813rem] leading-relaxed text-rf-ink-2">
                {tab === "about" ? (
                  <>
                    <p>{template.summary}</p>
                    <p className="mt-2 font-medium text-rf-ink">Scenario:</p>
                    <p>{template.scenario}</p>
                  </>
                ) : (
                  <dl className="space-y-2.5">
                    <div>
                      <dt className="text-rf-muted">Greeting</dt>
                      <dd className="mt-0.5">{template.greeting}</dd>
                    </div>
                    <div>
                      <dt className="text-rf-muted">Languages</dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        {template.languages.map((l) => (
                          <span key={l} className="rounded-full bg-rf-pill px-2 py-0.5 text-[0.7188rem]">
                            {l}
                          </span>
                        ))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-rf-muted">Voice</dt>
                      <dd className="mt-0.5">Natural · Priya (Telugu, female)</dd>
                    </div>
                  </dl>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** "Agent templates": filter pills, a grid of starting points, "View more", and the preview dialog. */
export function Templates() {
  const [filter, setFilter] = useState<"all" | TemplateCategory>("all");
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<AgentTemplate | null>(null);

  const matching = TEMPLATES.filter((t) => filter === "all" || t.category === filter);
  const shown = expanded ? matching : matching.slice(0, FIRST_ROWS);

  return (
    <section aria-labelledby="templates">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="templates" className="text-[0.9375rem] font-medium">
          Agent templates
        </h2>
        <PillTabs tabs={TEMPLATE_FILTERS} value={filter} onChange={setFilter} />
      </div>
      <motion.div layout className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((t) => (
            <motion.button
              key={t.id}
              layout
              type="button"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={ease.soft}
              onClick={() => setOpen(t)}
              className="group relative flex min-h-[8.25rem] flex-col rounded-2xl bg-rf-tile p-4 text-left transition-colors duration-150 hover:bg-rf-tile-hover"
            >
              <ArrowUpRight className="absolute right-3 top-3 size-4 text-rf-muted opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
              <IconTile icon={t.icon} tint={t.tint} />
              <p className="mt-3 text-[0.8125rem] font-medium">{t.name}</p>
              <p className="mt-1 line-clamp-3 text-[0.75rem] leading-[1.5] text-rf-muted">{t.summary}</p>
            </motion.button>
          ))}
        </AnimatePresence>
      </motion.div>
      {matching.length > FIRST_ROWS && (
        <div className="mt-3 flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => setExpanded((e) => !e)} icon={<ChevronDown className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />}>
            {expanded ? "View less" : "View more"}
          </Button>
        </div>
      )}
      <TemplateDialog template={open} onClose={() => setOpen(null)} />
    </section>
  );
}
