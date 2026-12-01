/**
 * Checks: what an owner wants to be sure of before publishing, written as a caller scenario and
 * what the agent should do. This file is the list itself, safe for the browser; checks.ts runs them.
 * Results are kept with the hash of the prompt they ran on, so the page can tell when the agent
 * has changed since.
 */

import type { TranscriptLine } from "@/lib/studio/practice";

export const MAX_CHECKS = 20;
export const CHECK_LIMITS = { name: 80, scenario: 600, expected: 600 } as const;

export type CheckRun = { passed: boolean; reason: string; transcript: TranscriptLine[]; ranAt: string; hash: string };

export type AgentCheck = { id: string; name: string; scenario: string; expected: string; lastRun: CheckRun | null };

const ID = /^[a-z0-9-]{1,40}$/i;

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function readRun(value: unknown): CheckRun | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.passed !== "boolean" || typeof r.ranAt !== "string") return null;
  const transcript = Array.isArray(r.transcript)
    ? r.transcript
        .map((line) => {
          const l = (line ?? {}) as Record<string, unknown>;
          return { role: l.role === "agent" ? "agent" : "caller", text: str(l.text, 2000) } as TranscriptLine;
        })
        .filter((l) => l.text)
        .slice(0, 30)
    : [];
  return { passed: r.passed, reason: str(r.reason, 600), transcript, ranAt: r.ranAt, hash: str(r.hash, 128) };
}

/** Checks as stored or sent from the browser: cleaned, capped, and without blanks. */
export function sanitizeChecks(value: unknown): AgentCheck[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const checks: AgentCheck[] = [];
  for (const item of value) {
    const c = (item ?? {}) as Record<string, unknown>;
    const id = typeof c.id === "string" && ID.test(c.id) ? c.id : "";
    const scenario = str(c.scenario, CHECK_LIMITS.scenario);
    const expected = str(c.expected, CHECK_LIMITS.expected);
    if (!id || seen.has(id) || !scenario || !expected) continue;
    seen.add(id);
    checks.push({ id, name: str(c.name, CHECK_LIMITS.name) || scenario.slice(0, CHECK_LIMITS.name), scenario, expected, lastRun: readRun(c.lastRun) });
    if (checks.length === MAX_CHECKS) break;
  }
  return checks;
}

/**
 * The list the owner saved, keeping each check's last result only while its scenario and
 * expectation are unchanged: a result for different words would be misleading.
 */
export function mergeCheckEdits(saved: AgentCheck[], edited: AgentCheck[]): AgentCheck[] {
  return edited.map((c) => {
    const old = saved.find((s) => s.id === c.id);
    return { ...c, lastRun: old && old.scenario === c.scenario && old.expected === c.expected ? old.lastRun : null };
  });
}

/** Pass, fail, not run, or ran on an earlier version of the agent. */
export function checkState(check: AgentCheck, hash: string): "passed" | "failed" | "stale" | "not_run" {
  if (!check.lastRun) return "not_run";
  if (check.lastRun.hash !== hash) return "stale";
  return check.lastRun.passed ? "passed" : "failed";
}
