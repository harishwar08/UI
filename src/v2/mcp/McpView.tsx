"use client";

import { ArrowUpRight, BarChart3, Bot, Megaphone, MousePointer2, Plug, Sparkles } from "lucide-react";
import { motion } from "motion/react";

import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { buttonClass } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { CopyButton } from "../settings/parts";
import { CodeBlock } from "./CodeBlock";

const MCP_URL = "https://mcp.repeatfree.in/voice-agents";
const SERVER_NAME = "repeatfree";

const CONFIG = { mcpServers: { [SERVER_NAME]: { url: MCP_URL } } };
const CONFIG_JSON = JSON.stringify(CONFIG, null, 2);
const CLAUDE_COMMAND = `claude mcp add --transport http ${SERVER_NAME} ${MCP_URL}`;
const VERIFY_PROMPT = "List my voice agents";

/** Cursor's one-click install link: the server's config, base64 encoded. */
function cursorLink(): string {
  const config = btoa(JSON.stringify({ url: MCP_URL }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(config)}`;
}

const ABILITIES = [
  { icon: Bot, title: "Build and edit agents", body: "Create an agent, change its prompt, voice or language, and publish it." },
  { icon: Megaphone, title: "Deploy and run campaigns", body: "Attach agents to numbers and start outbound campaigns." },
  { icon: BarChart3, title: "Read call analytics", body: "Ask how calls went, pull call logs and transcripts." },
];

function Step({ n, title, detail }: { n: number; title: string; detail: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-rf-line text-[0.7188rem] text-rf-muted">{n}</span>
      <div>
        <h3 className="text-[0.9063rem] font-medium text-rf-ink">{title}</h3>
        <p className="mt-0.5 text-[0.8125rem] text-rf-ink-2">{detail}</p>
      </div>
    </div>
  );
}

/** MCP: connect RepeatFree to Cursor, Claude, Windsurf or any MCP client. Setup is copy-paste; no backend call. */
export function McpView() {
  const toast = useToast();

  async function addToClaude() {
    try {
      await navigator.clipboard.writeText(CLAUDE_COMMAND);
      toast("Command copied. Paste it in your terminal to add RepeatFree to Claude Code.", "info");
    } catch {
      toast("Couldn't copy. Run: " + CLAUDE_COMMAND, "error");
    }
  }

  return (
    <>
      <PageHeader title="MCP" />
      <div className="mx-auto w-full max-w-[73.75rem] px-5 pb-16 pt-10 md:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,33.75rem)]">
          <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="max-w-[28.75rem] lg:pl-6">
            <span aria-hidden className="mb-7 flex size-[4.75rem] items-center justify-center rounded-[1.25rem] bg-rf-brand-soft">
              <Plug className="size-9 text-rf-brand" strokeWidth={1.6} />
            </span>
            <h1 className="text-[1.5rem] font-medium leading-tight tracking-[-0.015em] text-rf-ink">Connect RepeatFree over MCP</h1>
            <p className="mt-3 text-[0.9063rem] leading-relaxed text-rf-ink-2">
              Manage your voice agents, workflows, and deployments directly from Cursor, Claude, Windsurf, and any MCP-aware client.
            </p>
            <a href="/docs" className={buttonClass("secondary", "lg", "mt-6")}>
              Documentation <ArrowUpRight className="size-3.5" />
            </a>
          </motion.div>

          <motion.section variants={rise} initial="hidden" animate="show" custom={1} className="space-y-4 rounded-2xl border border-rf-line bg-rf-card p-5">
            <Step n={1} title="Add the RepeatFree MCP server" detail="Paste this into your client MCP config." />
            <div className="pl-9">
              <CodeBlock filename="mcp.json" code={CONFIG_JSON} />
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={cursorLink()} className={buttonClass("outline", "md")}>
                  <MousePointer2 className="size-3.5" /> Add to Cursor
                </a>
                <button type="button" onClick={addToClaude} className={buttonClass("outline", "md")}>
                  <Sparkles className="size-3.5 text-rf-brand" /> Add to Claude
                </button>
              </div>
            </div>
            <Step n={2} title="Verify the connection" detail="Ask your assistant to run a RepeatFree tool." />
            <div className="ml-9 flex items-center justify-between gap-2 rounded-xl border border-rf-line px-4 py-3">
              <span className="text-[0.8438rem] text-rf-ink">{VERIFY_PROMPT}</span>
              <CopyButton value={VERIFY_PROMPT} label="Copy prompt" />
            </div>
          </motion.section>
        </div>

        <motion.section variants={rise} initial="hidden" animate="show" custom={2} className="mt-14">
          <h2 className="text-[1.0625rem] font-medium tracking-[-0.01em] text-rf-ink">What you can do with the MCP</h2>
          <div className="mt-4 grid gap-6 sm:grid-cols-3">
            {ABILITIES.map((a) => (
              <div key={a.title} className="rounded-xl border border-rf-line bg-rf-card p-5">
                <a.icon className="size-4 text-rf-ink-2" strokeWidth={1.8} />
                <h3 className="mt-3 text-[0.8438rem] font-medium text-rf-ink">{a.title}</h3>
                <p className="mt-1 text-[0.7813rem] leading-relaxed text-rf-muted">{a.body}</p>
              </div>
            ))}
          </div>
        </motion.section>
      </div>
    </>
  );
}
