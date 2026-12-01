"use client";

import { Ban, BarChart3, Boxes, ChevronDown, ChevronRight, Code2, Download, Gauge, Globe, KeyRound, Layers, Megaphone, PhoneForwarded, Send, Share2, Workflow, Zap, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { ease, rise } from "../motion";
import { AskButton, PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { cn } from "../ui/cn";
import { useToast } from "../ui/Toast";
import { CodeBlock } from "./kit/CodeBlock";
import { Drawer } from "./kit/Drawer";
import { API_SNIPPETS, CODING_TOOLS } from "./snippets";

type Card = { id: string; title: string; text: string; icon: LucideIcon; tint: string };

const APIS: Card[] = [
  { id: "instant", title: "Instant outbound", text: "Place a single outbound call with one API request", icon: Send, tint: "text-[#4a5bd4]" },
  { id: "batch", title: "Batch outbound calling", text: "Run outbound calling campaigns at scale", icon: Layers, tint: "text-[#b08a1e]" },
  { id: "inbound", title: "Inbound deployments", text: "Deploy an agent on a number to answer inbound calls", icon: Download, tint: "text-[#3d8b3d]" },
  { id: "data", title: "Data fetch", text: "Fetch call outcomes, recordings, and transcripts", icon: BarChart3, tint: "text-[#c2312b]" },
  { id: "sdk", title: "Agents SDK", text: "Build and deploy an agent on your own stack", icon: Code2, tint: "text-[#d9661f]" },
  { id: "dnd", title: "DND lists", text: "Manage do not disturb lists", icon: Ban, tint: "text-[#9b2459]" },
];

const RECIPES: Card[] = [
  { id: "moengage", title: "MoEngage", text: "Trigger RepeatFree voice calls straight from your MoEngage journeys", icon: Megaphone, tint: "text-rf-brand" },
  { id: "callback", title: "Outbound with inbound callback", text: "Campaign with callback fallback", icon: PhoneForwarded, tint: "text-[#4a5bd4]" },
  { id: "embed", title: "Embed an agent on your website", text: "Drop an agent on any page", icon: Globe, tint: "text-[#3d8b3d]" },
  { id: "zapier", title: "Zapier", text: "Call from any Zap", icon: Zap, tint: "text-[#ff4f00]" },
  { id: "make", title: "Make", text: "Call from a scenario", icon: Boxes, tint: "text-[#6d00cc]" },
  { id: "hubspot", title: "HubSpot", text: "Call from workflows", icon: Share2, tint: "text-[#ff7a59]" },
  { id: "n8n", title: "n8n", text: "Call from a workflow", icon: Workflow, tint: "text-[#ea4b71]" },
  { id: "rates", title: "Balancing rate limits", text: "Pace calls under provider limits", icon: Gauge, tint: "text-[#4a5bd4]" },
];

/** "Set up for AI coding tool ⌄": a small menu of tools; picking one copies its MCP setup. */
function CodingToolMenu() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <Button variant="outline" size="lg" className="h-11 px-5 text-[0.875rem]" iconRight={<ChevronDown className={cn("size-4 transition-transform duration-150", open && "rotate-180")} />} onClick={() => setOpen((v) => !v)}>
        Set up for AI coding tool
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: ease.fast }} transition={ease.fast} className="absolute left-0 top-full z-30 mt-1.5 w-full origin-top rounded-2xl border border-rf-line bg-rf-card p-1 shadow-rf-pop">
            {CODING_TOOLS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setOpen(false);
                  void navigator.clipboard?.writeText(t.text).then(() => toast(`Copied the ${t.label} setup`));
                }}
                className="flex w-full rounded-xl px-3 py-2 text-left text-[0.8125rem] text-rf-ink-2 hover:bg-rf-tile"
              >
                {t.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Deploy with code: the API entry points as cards that open their code, and recipes for other tools. */
export function DeployView() {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = APIS.find((c) => c.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Deploy with code"
        ask={false}
        actions={
          <>
            <ButtonLink href="/dashboard/settings" variant="outline" icon={<KeyRound className="size-3.5" />}>
              API keys
            </ButtonLink>
            <ButtonLink href="/docs" target="_blank" rel="noopener noreferrer" variant="secondary" icon={<Code2 className="size-3.5" />}>
              Read docs
            </ButtonLink>
            <AskButton />
          </>
        }
      />
      <div className="mx-auto w-full max-w-[57.5rem] px-5 pb-20">
        <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="flex flex-col items-center pb-14 pt-[clamp(2rem,8vh,5.5rem)]">
          <h1 className="text-[2rem] font-normal tracking-[-0.02em]">Build voice agents with code</h1>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <CodingToolMenu />
            <ButtonLink href="/dashboard/settings" size="lg" className="h-11 px-5 text-[0.875rem]" icon={<KeyRound className="size-4" />}>
              Generate API key
            </ButtonLink>
          </div>
        </motion.div>

        <motion.h2 variants={rise} initial="hidden" animate="show" custom={1} className="mb-4 text-[1.0625rem] font-medium">
          Deploy with APIs
        </motion.h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {APIS.map((c, i) => (
            <motion.button key={c.id} type="button" variants={rise} initial="hidden" animate="show" custom={2 + i * 0.5} onClick={() => setOpenId(c.id)} className="group relative flex min-h-[9.375rem] flex-col rounded-2xl border border-rf-line bg-rf-card p-4 text-left transition-[box-shadow,border-color] duration-200 hover:border-rf-line-strong hover:shadow-[0_8px_24px_-16px_rgb(17_17_17/0.3)]">
              <ChevronRight className="absolute right-4 top-4 size-4 -translate-x-1 text-rf-muted opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
              <c.icon className={cn("size-8", c.tint)} strokeWidth={1.8} />
              <span className="mt-5 text-[0.9063rem] font-medium">{c.title}</span>
              <span className="mt-1 text-[0.8438rem] leading-snug text-rf-muted">{c.text}</span>
            </motion.button>
          ))}
        </div>

        <motion.h2 variants={rise} initial="hidden" animate="show" custom={5} className="mb-4 mt-12 text-[1.0625rem] font-medium">
          Recipes &amp; Guides
        </motion.h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {RECIPES.map((c, i) => (
            <motion.a key={c.id} href={`/docs#${c.id}`} target="_blank" rel="noopener noreferrer" variants={rise} initial="hidden" animate="show" custom={5 + i * 0.4} className="group flex items-center gap-4 rounded-2xl border border-rf-line bg-rf-card p-4 transition-[box-shadow,border-color] duration-200 hover:border-rf-line-strong hover:shadow-[0_8px_24px_-16px_rgb(17_17_17/0.3)]">
              <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-rf-tile">
                <c.icon className={cn("size-6", c.tint)} strokeWidth={1.8} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[0.9063rem] font-medium">{c.title}</span>
                <span className="mt-0.5 line-clamp-2 text-[0.8438rem] leading-snug text-rf-muted">{c.text}</span>
              </span>
            </motion.a>
          ))}
        </div>
      </div>

      <Drawer open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.title ?? ""} subtitle={open?.text}>
        {open && <CodeBlock key={open.id} snippets={API_SNIPPETS[open.id] ?? []} />}
      </Drawer>
    </>
  );
}
