"use client";

import { ArrowUp, Bot, Loader2, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Recents, type RecentAgent } from "../../home/Recents";
import { Templates } from "../../home/Templates";
import { rise } from "../../motion";
import { PageBody, PageHeader } from "../../shell/PageHeader";
import { Button } from "../../ui/Button";
import { cn } from "../../ui/cn";
import { useToast } from "../../ui/Toast";
import { createAgent, freshAgentName } from "./createAgent";

const PLACEHOLDER =
  "Build a voice agent that answers customer calls. Greet the caller, help with their questions, and connect them to a person when you can't. Keep it friendly and brief.";

/** "Start building your voice agent": the prompt box that hands a description to Ask AI in a new agent. */
function Hero({ busy, onSubmit }: { busy: boolean; onSubmit: (prompt: string) => void }) {
  const [text, setText] = useState("");
  const ready = text.trim().length > 0 && !busy;
  const submit = () => ready && onSubmit(text.trim());
  return (
    <section className="flex flex-col items-center pt-6">
      <Bot aria-hidden className="size-[7.5rem] text-rf-line-strong [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" strokeWidth={1.4} />
      <h1 className="mt-6 text-center text-[1.875rem] font-medium tracking-[-0.02em]">Start building your voice agent</h1>
      <div className="relative mt-7 w-full max-w-[45rem] rounded-2xl border border-rf-line bg-rf-card focus-within:border-rf-line-strong">
        <textarea
          aria-label="Describe your agent"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={PLACEHOLDER}
          className="block h-[8.625rem] w-full resize-none bg-transparent px-4 pb-14 pt-3.5 text-[0.9063rem] leading-relaxed outline-none placeholder:text-rf-subtle"
        />
        <button
          type="button"
          aria-label="Create agent"
          onClick={submit}
          disabled={!ready}
          className={cn("absolute bottom-3 right-3 flex size-9 items-center justify-center rounded-full text-white transition-colors duration-150", ready ? "bg-rf-ink hover:bg-black" : "bg-rf-subtle")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
        </button>
      </div>
    </section>
  );
}

/** Agents: describe a new agent or start from scratch, the recent agents, and templates. */
export function AgentsView({ agents }: { agents: RecentAgent[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const create = async (prompt: string | null) => {
    if (busy) return;
    setBusy(true);
    const result = await createAgent(freshAgentName());
    if (!result.ok) {
      setBusy(false);
      toast(result.error, "error");
      return;
    }
    const query = prompt ? `?ai=1&q=${encodeURIComponent(prompt)}` : "";
    router.push(`/dashboard/agents/${result.id}${query}`);
  };

  const sections = [
    <Hero key="hero" busy={busy} onSubmit={(p) => void create(p)} />,
    agents.length > 0 ? <Recents key="recents" agents={agents} /> : null,
    <Templates key="templates" />,
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title="Agents"
        actions={
          <Button onClick={() => void create(null)} disabled={busy} icon={<Plus className="size-4" />}>
            Create from scratch
          </Button>
        }
      />
      <PageBody className="space-y-14 pt-8">
        {sections.map((section, i) => (
          <motion.div key={i} variants={rise} initial="hidden" animate="show" custom={i}>
            {section}
          </motion.div>
        ))}
      </PageBody>
    </>
  );
}
