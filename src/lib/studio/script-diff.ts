/**
 * What changed between two versions of a script, in plain words, so the owner can check an AI
 * edit before accepting it. Questions are matched by their wording.
 */

import { WELCOME_MODE_NAMES, type AgentConfig } from "@/lib/studio/agent-config";

type Script = AgentConfig["script"];

export type ScriptChange = { kind: "added" | "removed" | "changed"; what: string; before?: string; after?: string };

export const AGENT_BEHAVIOUR = "Agent behaviour";
export const CALL_FLOW = "Call flow";

const sameQuestion = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function scriptChanges(before: Script, after: Script): ScriptChange[] {
  const changes: ScriptChange[] = [];

  if (before.welcomeMode !== after.welcomeMode) {
    changes.push({ kind: "changed", what: "How the call opens", before: WELCOME_MODE_NAMES[before.welcomeMode], after: WELCOME_MODE_NAMES[after.welcomeMode] });
  }
  if (before.welcome !== after.welcome) {
    changes.push({ kind: !before.welcome ? "added" : !after.welcome ? "removed" : "changed", what: "Opening line", before: before.welcome, after: after.welcome });
  }
  if (before.strictness !== after.strictness) {
    changes.push({ kind: "changed", what: "How closely to follow the script", before: `${before.strictness} of 5`, after: `${after.strictness} of 5` });
  }

  for (const [what, a, b] of [
    [AGENT_BEHAVIOUR, before.behaviour, after.behaviour],
    [CALL_FLOW, before.flow, after.flow],
  ] as const) {
    if (a !== b) changes.push({ kind: !a ? "added" : !b ? "removed" : "changed", what, before: a, after: b });
  }

  for (const faq of after.faqs) {
    const old = before.faqs.find((f) => sameQuestion(f.question, faq.question));
    if (!old) changes.push({ kind: "added", what: `Question: ${faq.question}`, after: faq.answer });
    else if (old.answer !== faq.answer) changes.push({ kind: "changed", what: `Question: ${faq.question}`, before: old.answer, after: faq.answer });
  }
  for (const faq of before.faqs) {
    if (!after.faqs.some((f) => sameQuestion(f.question, faq.question))) changes.push({ kind: "removed", what: `Question: ${faq.question}`, before: faq.answer });
  }

  for (const rule of after.endRules) if (!before.endRules.includes(rule)) changes.push({ kind: "added", what: "End rule", after: rule });
  for (const rule of before.endRules) if (!after.endRules.includes(rule)) changes.push({ kind: "removed", what: "End rule", before: rule });
  if (before.builtInEndRule !== after.builtInEndRule) {
    changes.push({ kind: after.builtInEndRule ? "added" : "removed", what: "Built-in end rule (goodbye, has what they need, asks not to be called)" });
  }

  return changes;
}
