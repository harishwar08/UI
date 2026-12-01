"use client";

import { useState } from "react";

import { FieldIssues, SmallButton } from "@/components/studio/fields";
import { VariableField } from "@/components/studio/VariableField";
import type { AgentConfig } from "@/lib/studio/agent-config";
import { COMPILE_LIMITS, type CompileIssue, type CompileResult } from "@/lib/studio/compile";

const PROMPT_BOX = "max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-[13px] leading-relaxed text-ink";

/**
 * The prompt calls hear. The sections build it until the owner edits it; from then on their text
 * is used as written, and the built one stays beside it to copy later changes from.
 */
export function PromptTab({
  prompt,
  compiled,
  issues,
  onChange,
}: {
  prompt: AgentConfig["prompt"];
  compiled: CompileResult;
  issues: CompileIssue[];
  onChange: (prompt: AgentConfig["prompt"]) => void;
}) {
  const [showBuilt, setShowBuilt] = useState(false);
  const { custom } = prompt;

  if (custom === null) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">Built from the other sections. It updates as you edit them, and going live sends it.</p>
          <SmallButton onClick={() => onChange({ custom: compiled.built.instructions, builtFrom: compiled.built.hash })}>Edit prompt</SmallButton>
        </div>
        <pre className={PROMPT_BOX}>{compiled.config.instructions}</pre>
      </div>
    );
  }

  const behind = prompt.builtFrom !== compiled.built.hash;
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border bg-background px-4 py-3 text-sm">
        <p className="font-semibold text-ink">You&apos;re writing this prompt yourself</p>
        <p className="mt-1 text-foreground">
          Calls hear exactly this text, and going live sends it. Changes in Conversation, Call rules and Agent Memory no longer reach it; the
          opening line, voice, silence timers and skills still apply, and so do your documents.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {behind ? (
            <SmallButton onClick={() => onChange({ ...prompt, builtFrom: compiled.built.hash })}>I&apos;ve added the changes</SmallButton>
          ) : null}
          <SmallButton onClick={() => setShowBuilt(!showBuilt)}>{showBuilt ? "Hide the built prompt" : "Show the built prompt"}</SmallButton>
          <SmallButton
            onClick={() => {
              if (window.confirm("Go back to the prompt built from your sections? What you wrote here will be lost.")) onChange({ custom: null, builtFrom: null });
            }}
          >
            Go back to the built prompt
          </SmallButton>
        </div>
      </div>
      <VariableField
        label="Full prompt"
        value={custom}
        onChange={(text) => onChange({ ...prompt, custom: text })}
        max={COMPILE_LIMITS.instructions}
        rows={24}
        className="font-mono"
      />
      <FieldIssues issues={issues} />
      {showBuilt ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">What your sections build now. Copy across anything you want calls to hear.</p>
          <pre className={PROMPT_BOX}>{compiled.built.instructions}</pre>
        </div>
      ) : null}
    </div>
  );
}
