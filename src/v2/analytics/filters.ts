import { STATUS_LABELS, type CallRow } from "./types";

type Accessor = { kind: "text" | "number"; read: (c: CallRow) => string | number | null };

/** The caller's average reply time in ms: agent turn end to the caller's next turn start. */
function userReplyMs(c: CallRow): number | null {
  const gaps: number[] = [];
  c.turns.forEach((t, i) => {
    const prev = c.turns[i - 1];
    if (prev && prev.role === "agent" && t.role === "user" && prev.end !== null && t.start !== null) gaps.push((t.start - prev.end) * 1000);
  });
  return gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
}

/** The reference's "Add filter" fields, each read from a call row (null where we keep no such data). */
export const FILTER_FIELDS: Record<string, Accessor> = {
  "Attempt ID": { kind: "text", read: (c) => c.attemptId },
  "Interaction ID": { kind: "text", read: (c) => c.interactionId },
  "User identifier": { kind: "text", read: (c) => c.phone },
  "Connectivity Status": { kind: "text", read: (c) => STATUS_LABELS[c.status] },
  "Failure Reason": { kind: "text", read: (c) => c.failureReason },
  "Duration (seconds)": { kind: "number", read: (c) => c.duration },
  Language: { kind: "text", read: () => null },
  "Message Count": { kind: "number", read: (c) => c.turns.length },
  "Avg Agent Response Time": { kind: "number", read: (c) => c.latencyMs },
  "Avg User Response Time": { kind: "number", read: userReplyMs },
  "User Contact": { kind: "text", read: (c) => c.phone },
  "Cohort ID": { kind: "text", read: (c) => c.campaign },
  "Call Type": { kind: "text", read: (c) => c.callType },
  user_name: { kind: "text", read: (c) => c.leadName },
  call_summary: { kind: "text", read: (c) => c.summary },
  Outcome: { kind: "text", read: (c) => c.outcome },
};

export type FieldFilter = { id: number; field: string; value: string };

export type FilterState = { campaigns: string[]; fields: FieldFilter[] };

function matches(call: CallRow, f: FieldFilter): boolean {
  const q = f.value.trim();
  if (!q) return true;
  const accessor = FILTER_FIELDS[f.field];
  if (!accessor) return true;
  const v = accessor.read(call);
  if (v === null) return false;
  if (accessor.kind === "number") {
    const min = Number(q.replace(/[^\d.]/g, ""));
    return Number.isFinite(min) ? Number(v) >= min : true;
  }
  return String(v).toLowerCase().includes(q.toLowerCase());
}

export function applyFilters(calls: CallRow[], state: FilterState): CallRow[] {
  return calls.filter(
    (c) => (state.campaigns.length === 0 || (c.campaign !== null && state.campaigns.includes(c.campaign))) && state.fields.every((f) => matches(c, f)),
  );
}
