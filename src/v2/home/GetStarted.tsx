"use client";

import { Check } from "lucide-react";
import { motion } from "motion/react";

import { ButtonLink } from "../ui/Button";
import { cn } from "../ui/cn";

export type SetupStep = { title: string; detail: string; done: boolean; action: { label: string; href: string } };

/** A step's marker: a check once done, a slowly turning dashed ring for the next one, a ring after. */
function Marker({ state }: { state: "done" | "next" | "later" }) {
  if (state === "done") {
    return (
      <span className="flex size-[1.125rem] items-center justify-center rounded-full bg-rf-good text-white">
        <Check className="size-3" strokeWidth={3} />
      </span>
    );
  }
  if (state === "next") {
    return (
      <svg viewBox="0 0 20 20" className="size-[1.125rem] animate-rf-spin-slow text-rf-brand" aria-hidden>
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 3" />
      </svg>
    );
  }
  return <span className="size-[1.125rem] rounded-full border-[0.0938rem] border-rf-line-strong" />;
}

/** "Get started · 1 of 3 done": the three steps to a live agent, with the next one's button. */
export function GetStarted({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const nextIndex = steps.findIndex((s) => !s.done);

  return (
    <section aria-labelledby="get-started">
      <h2 id="get-started" className="text-[0.9375rem] font-medium">
        Get started <span className="ml-1 text-[0.7813rem] font-normal text-rf-subtle">· {done} of {steps.length} done</span>
      </h2>
      <ol className="mt-3 rounded-2xl border border-rf-line bg-rf-card px-5 py-3">
        {steps.map((step, i) => {
          const state = step.done ? "done" : i === nextIndex ? "next" : "later";
          return (
            <li key={step.title} className="relative flex items-start gap-3.5 py-2.5">
              {i < steps.length - 1 && <span aria-hidden className="absolute left-[0.5313rem] top-[2.125rem] h-[calc(100%-1.375rem)] w-px bg-rf-line" />}
              <span className="mt-0.5">
                <Marker state={state} />
              </span>
              <div className={cn("min-w-0 flex-1", state === "done" && "opacity-55")}>
                <p className="text-[0.8125rem] font-medium">{step.title}</p>
                <p className="mt-0.5 text-[0.75rem] text-rf-muted">{step.detail}</p>
              </div>
              {state === "next" && (
                <motion.span initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} className="self-center">
                  <ButtonLink href={step.action.href}>{step.action.label}</ButtonLink>
                </motion.span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
