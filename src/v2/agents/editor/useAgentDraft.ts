"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { AgentConfig } from "@/lib/studio/agent-config";
import type { CompileIssue } from "@/lib/studio/compile";
import type { StudioAgentView } from "@/lib/studio/load";

import { useToast } from "../../ui/Toast";

// The reference saves on its own a moment after an edit and says "Changes saved".
const SAVE_AFTER_MS = 900;

export type SaveState = "saved" | "dirty" | "saving" | "error";

export type AgentDraft = {
  view: StudioAgentView;
  config: AgentConfig;
  saveState: SaveState;
  publishing: boolean;
  /** Applies an edit to the draft; it's saved to the server a moment later. */
  update: (change: (config: AgentConfig) => AgentConfig) => void;
  publish: () => Promise<void>;
};

type SaveResult = { ok: true; view: StudioAgentView } | { ok: false; error: string };

async function saveDraft(employeeId: string, config: AgentConfig, revision: number): Promise<SaveResult> {
  try {
    const res = await fetch(`/api/studio/agents/${employeeId}/draft`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes: config, revision }),
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const error = data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "Could not save.";
      return { ok: false, error };
    }
    return { ok: true, view: data as StudioAgentView };
  } catch {
    return { ok: false, error: "Could not reach the server. Your changes are still here." };
  }
}

/**
 * The agent being edited: the Studio draft (agent_configs.draft) the editor shows, saved through
 * the same draft API the Studio uses, and published through its publish API.
 */
export function useAgentDraft(initial: StudioAgentView): AgentDraft {
  const toast = useToast();
  const [view, setView] = useState(initial);
  const [config, setConfig] = useState(initial.draft);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [publishing, setPublishing] = useState(false);
  const timer = useRef<number | null>(null);
  const latest = useRef({ config, revision: initial.revision });
  const inFlight = useRef<Promise<void> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (inFlight.current) await inFlight.current;
    const { config: sent, revision } = latest.current;
    setSaveState("saving");
    const run = saveDraft(initial.employeeId, sent, revision).then((result) => {
      if (!result.ok) {
        setSaveState("error");
        toast(result.error, "error");
        return;
      }
      latest.current = { ...latest.current, revision: result.view.revision };
      setView(result.view);
      // Edits made while saving stay; they go out with the next save.
      if (latest.current.config === sent) {
        setSaveState("saved");
        toast("Changes saved");
      }
    });
    inFlight.current = run;
    await run;
    inFlight.current = null;
  }, [initial.employeeId, toast]);

  const update = useCallback(
    (change: (config: AgentConfig) => AgentConfig) => {
      setConfig((current) => {
        const next = change(current);
        latest.current = { ...latest.current, config: next };
        return next;
      });
      setSaveState("dirty");
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [flush],
  );

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const publish = useCallback(async () => {
    setPublishing(true);
    try {
      if (timer.current || saveState === "dirty") await flush();
      const res = await fetch(`/api/studio/agents/${initial.employeeId}/publish`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as { error?: string; errors?: CompileIssue[]; view?: StudioAgentView; unchanged?: boolean; version?: number } | null;
      if (!res.ok) {
        const detail = data?.errors?.map((e) => e.message).join(" ");
        toast([data?.error ?? "Could not publish.", detail].filter(Boolean).join(" "), "error");
        return;
      }
      if (data?.view) {
        setView(data.view);
        latest.current = { config: data.view.draft, revision: data.view.revision };
        setConfig(data.view.draft);
      }
      toast(data?.unchanged ? "Nothing changed since the last publish" : `Published${data?.version ? ` as v${data.version}` : ""}`);
    } catch {
      toast("Could not reach the server. Try publishing again.", "error");
    } finally {
      setPublishing(false);
    }
  }, [flush, initial.employeeId, saveState, toast]);

  return { view, config, saveState, publishing, update, publish };
}
