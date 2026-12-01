"use client";

import { ArrowUpRight, CheckCircle2, Loader2, Play, Plus, ScrollText, XCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { AgentConfig } from "@/lib/studio/agent-config";

import { SearchPill } from "../../../home/Recents";
import { ease, rise } from "../../../motion";
import { Button } from "../../../ui/Button";
import { PillTabs } from "../../../ui/PillTabs";
import { useToast } from "../../../ui/Toast";
import { newId, type TestCase } from "../../fixtures";
import { RowMenu, TabToolbar, TableCard, TableRow } from "../../ui/Table";
import { TestsArt } from "../tools/EmptyArt";
import { TestChooser, TestForm } from "./NewTestDialogs";

export type TestRun = { id: string; at: string; passed: number; failed: number };

const COLS = "1fr 6.25rem 7.5rem 2.5rem";
const RUN_MS = 1800;
const SKELETON_MS = 450;

type Step = "closed" | "choose" | "form";

function Status({ status }: { status: TestCase["status"] }) {
  if (status === "running") return <Loader2 className="size-4 animate-spin text-rf-muted" aria-label="Running" />;
  if (status === "passed") return <span className="inline-flex items-center gap-1 text-rf-good"><CheckCircle2 className="size-4" /> Passed</span>;
  if (status === "failed") return <span className="inline-flex items-center gap-1 text-rf-bad"><XCircle className="size-4" /> Failed</span>;
  return <span className="text-rf-muted">-</span>;
}

/** Suggested cases from the agent's own greeting and instructions, for "Set of test cases". */
function suiteFor(config: AgentConfig): TestCase[] {
  const who = config.identity.name;
  return [
    { id: newId("test"), name: "Caller asks for a person", scenario: "The caller wants to speak to someone at the business.", behaviors: [`${who} offers to arrange a callback`], status: "idle" },
    { id: newId("test"), name: "Caller is busy", scenario: "The caller says they are driving and can't talk now.", behaviors: [`${who} offers a better time and ends politely`], status: "idle" },
    { id: newId("test"), name: "Off-topic question", scenario: "The caller asks about something the business doesn't do.", behaviors: [`${who} says so and steers back`], status: "idle" },
  ];
}

/** Automated tests: write cases or let AI make a set, run them, and see what passed. */
export function TestsTab({ config, tests, runs, onTests, onRuns }: { config: AgentConfig; tests: TestCase[]; runs: TestRun[]; onTests: (t: TestCase[] | ((t: TestCase[]) => TestCase[])) => void; onRuns: (r: TestRun[]) => void }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"tests" | "runs">("tests");
  const [query, setQuery] = useState("");
  const [step, setStep] = useState<Step>("closed");
  const [fromList, setFromList] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const latest = useRef(tests);
  const latestRuns = useRef(runs);
  useEffect(() => {
    latest.current = tests;
    latestRuns.current = runs;
  }, [tests, runs]);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), SKELETON_MS);
    // Runs finish even if the tab is left: their results land in the editor's state.
    return () => window.clearTimeout(t);
  }, []);

  const run = (ids: string[]) => {
    onTests((all) => all.map((t) => (ids.includes(t.id) ? { ...t, status: "running" } : t)));
    window.setTimeout(() => {
      const picked = latest.current.filter((t) => ids.includes(t.id));
      const passedIds = picked.filter((t) => t.behaviors.length > 0).map((t) => t.id);
      onTests((all) => all.map((t) => (ids.includes(t.id) ? { ...t, status: passedIds.includes(t.id) ? "passed" : "failed" } : t)));
      onRuns([{ id: newId("run"), at: new Date().toISOString(), passed: passedIds.length, failed: picked.length - passedIds.length }, ...latestRuns.current]);
    }, RUN_MS);
  };

  const openForm = (list: boolean) => {
    setFromList(list);
    setFormKey((k) => k + 1);
    setStep("form");
  };

  const q = query.trim().toLowerCase();
  const shown = tests.filter((t) => t.name.toLowerCase().includes(q));

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[42.625rem] space-y-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-7 animate-rf-shimmer rounded-lg bg-gradient-to-r from-rf-pill to-rf-tile" />
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[51rem]">
      {tests.length === 0 ? (
        <motion.div variants={rise} initial="hidden" animate="show" className="flex flex-col items-center pt-16 text-center">
          <TestsArt />
          <h3 className="mt-8 text-[1.1875rem] font-medium tracking-[-0.01em]">Know if your agent works</h3>
          <p className="mt-2 max-w-[23.75rem] text-[0.875rem] leading-[1.55] text-rf-ink-2">Create test cases or let AI generate them — then run them and see exactly what passed, what failed, and why.</p>
          <div className="mt-6 flex gap-2">
            <Button variant="outline" size="lg" icon={<ArrowUpRight className="size-4" />} onClick={() => toast("Docs open in a new tab once they're published", "info")}>
              Read docs
            </Button>
            <Button size="lg" icon={<Plus className="size-4" />} onClick={() => setStep("choose")}>
              New test
            </Button>
          </div>
        </motion.div>
      ) : (
        <>
          <TabToolbar
            left={<PillTabs framed tabs={[{ value: "tests", label: "Tests" }, { value: "runs", label: "Runs" }]} value={tab} onChange={setTab} />}
            right={
              <>
                <SearchPill value={query} onChange={setQuery} className="h-9 w-[15rem]" />
                <Button variant="secondary" size="lg" icon={<Plus className="size-4" />} onClick={() => openForm(true)}>
                  Add test
                </Button>
                <Button size="lg" icon={<Play className="size-4" />} onClick={() => run(tests.map((t) => t.id))}>
                  Run all
                </Button>
              </>
            }
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.soft}>
              {tab === "tests" ? (
                <TableCard columns={["Test", "Status", "Run", ""]} template={COLS}>
                  {shown.map((t) => (
                    <TableRow key={t.id} id={t.id} template={COLS}>
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-rf-tile">
                          <ScrollText className="size-3.5 text-rf-ink-2" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[0.875rem]">{t.name}</span>
                          <span className="block truncate text-[0.75rem] text-rf-muted">{t.scenario}</span>
                        </span>
                      </span>
                      <Status status={t.status} />
                      <span>
                        <Button variant="secondary" size="sm" disabled={t.status === "running"} icon={<Play className="size-3.5" />} onClick={() => run([t.id])}>
                          Run
                        </Button>
                      </span>
                      <RowMenu onDelete={() => onTests((all) => all.filter((x) => x.id !== t.id))} />
                    </TableRow>
                  ))}
                </TableCard>
              ) : (
                <TableCard columns={["Run", "Passed", "Failed", ""]} template={COLS}>
                  {runs.map((r) => (
                    <TableRow key={r.id} id={r.id} template={COLS}>
                      <span>{new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                      <span className="text-rf-good">{r.passed}</span>
                      <span className="text-rf-bad">{r.failed}</span>
                      <span />
                    </TableRow>
                  ))}
                  {runs.length === 0 && <p className="px-3 py-8 text-center text-[0.7813rem] text-rf-muted">No runs yet. Run a test to see it here.</p>}
                </TableCard>
              )}
            </motion.div>
          </AnimatePresence>
        </>
      )}

      <TestChooser
        open={step === "choose"}
        onClose={() => setStep("closed")}
        onSingle={() => openForm(false)}
        onSet={() => {
          setStep("closed");
          onTests((all) => [...all, ...suiteFor(config)]);
          toast("3 test cases generated");
        }}
      />
      <TestForm
        key={formKey}
        open={step === "form"}
        backLabel={fromList ? "Cancel" : "Back"}
        onBack={() => setStep(fromList ? "closed" : "choose")}
        onClose={() => setStep("closed")}
        onCreate={(test) => {
          onTests((all) => [...all, test]);
          setStep("closed");
          toast("Test created");
        }}
      />
    </div>
  );
}
