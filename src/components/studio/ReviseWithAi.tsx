"use client";

import { useState } from "react";

import { SpeakButton } from "@/components/studio/SpeakButton";
import { SmallButton, input } from "@/components/studio/fields";
import { AI_LIMITS, type AgentConfig } from "@/lib/studio/agent-config";
import { scriptChanges, type ScriptChange } from "@/lib/studio/script-diff";

type Script = AgentConfig["script"];
type Proposal = { from: Script; script: Script; changes: ScriptChange[] };

const KIND: Record<ScriptChange["kind"], { label: string; tone: string }> = {
  added: { label: "Added", tone: "text-emerald-700 dark:text-emerald-300" },
  removed: { label: "Removed", tone: "text-red-700 dark:text-red-300" },
  changed: { label: "Changed", tone: "text-amber-800 dark:text-amber-300" },
};

/**
 * "Change with AI" on the Call script tab: the owner says what to change, typed or spoken, and
 * sees every change before it is added to the draft. Accepting only changes the editor; saving
 * the draft keeps it.
 */
export function ReviseWithAi({ employeeId, config, onAccept }: { employeeId: string; config: AgentConfig; onAccept: (script: Script) => void }) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);

  async function ask() {
    setBusy(true);
    setMessage(null);
    setProposal(null);
    const from = config.script;
    try {
      const res = await fetch("/api/studio/ai/revise-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: employeeId, config, instruction }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.script) {
        setMessage({ kind: "error", text: data?.error ?? "Couldn't change the script. Try again." });
        return;
      }
      const changes = scriptChanges(from, data.script);
      if (!changes.length) setMessage({ kind: "error", text: "The AI didn't change anything. Try saying it another way." });
      else setProposal({ from, script: data.script, changes });
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(false);
    }
  }

  function accept() {
    if (!proposal) return;
    // Edits made while the AI was working would be lost, so ask again on top of them instead.
    if (JSON.stringify(proposal.from) !== JSON.stringify(config.script)) {
      setProposal(null);
      setMessage({ kind: "error", text: "The script changed while the AI was working. Ask again so your edits are kept." });
      return;
    }
    onAccept(proposal.script);
    setProposal(null);
    setInstruction("");
    setMessage({ kind: "ok", text: "Changes added. Save the draft to keep them." });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
        <p className="text-sm text-muted">Say what to change, and check each change before it&apos;s added.</p>
        <SmallButton onClick={() => setOpen(true)}>Change with AI</SmallButton>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor="ai-change" className="text-sm font-semibold text-ink">
          What should change?
        </label>
        <span className="flex items-center gap-2">
          <SpeakButton language={config.languages.main} onText={(text) => setInstruction((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}${text}`.slice(0, AI_LIMITS.instruction))} />
          <SmallButton onClick={() => setOpen(false)}>Close</SmallButton>
        </span>
      </div>
      <textarea
        id="ai-change"
        value={instruction}
        rows={3}
        maxLength={AI_LIMITS.instruction}
        placeholder="Ask about their budget before the site visit, and add a question about parking."
        onChange={(e) => setInstruction(e.target.value)}
        className={`${input} resize-y bg-surface`}
      />
      <div className="flex items-center justify-end">
        <SmallButton onClick={ask} disabled={busy || !instruction.trim()}>
          {busy ? "Working…" : "Suggest changes"}
        </SmallButton>
      </div>

      {proposal ? (
        <div className="space-y-3 border-t border-border pt-3">
          <p className="text-sm font-semibold text-ink">
            {proposal.changes.length} change{proposal.changes.length === 1 ? "" : "s"}
          </p>
          <ul className="space-y-2">
            {proposal.changes.map((change, i) => (
              <li key={i} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
                <p>
                  <span className={`font-semibold ${KIND[change.kind].tone}`}>{KIND[change.kind].label}</span>{" "}
                  <span className="text-ink">{change.what}</span>
                </p>
                {change.before && change.kind !== "added" ? (
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted line-through decoration-muted/60">{change.before}</p>
                ) : null}
                {change.after && change.kind !== "removed" ? <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">{change.after}</p> : null}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <SmallButton onClick={() => setProposal(null)}>Discard</SmallButton>
            <SmallButton onClick={accept}>Accept changes</SmallButton>
          </div>
        </div>
      ) : null}

      {message ? (
        <p role="status" className={`text-sm ${message.kind === "ok" ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
