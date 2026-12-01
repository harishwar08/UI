"use client";

import type { TrainingKind } from "@/lib/studio/training-list";

export type Message = { kind: "ok" | "error"; text: string };

export function Status({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <p role="status" className={`text-sm ${message.kind === "ok" ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
      {message.text}
    </p>
  );
}

export function KindSwitch({ value, onChange }: { value: TrainingKind; onChange: (kind: TrainingKind) => void }) {
  return (
    <span className="inline-flex overflow-hidden rounded-md border border-border text-xs font-semibold" role="group" aria-label="Fact or rule">
      {(["fact", "rule"] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
          className={`px-2.5 py-1 transition ${value === kind ? "bg-ink text-surface" : "bg-surface text-muted hover:text-foreground"}`}
        >
          {kind === "fact" ? "Fact" : "Rule"}
        </button>
      ))}
    </span>
  );
}
