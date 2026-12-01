/**
 * A Studio test call on our own engine, as studio_test_calls.engine_state keeps it: the worker
 * writes it while the call runs (/api/engine/calls/progress) and when it ends (the call's report),
 * and the Studio reads it in place of Cartesia's record of the call.
 */

import type { Json } from "@/lib/database.types";
import type { TranscriptLine } from "@/lib/studio/practice";

export type EngineTestState = {
  status: "ringing" | "live" | "ended";
  answered_at: string | null;
  /** Answered time, once it has ended; null when it wasn't answered. */
  seconds: number | null;
  transcript: TranscriptLine[];
  /** Why it ended, in call-details.ts's words; only once it has. */
  end_reason: string | null;
  /** Whether it reached the owner, once it has ended. */
  connected: boolean;
};

export function isEngineCall(callId: string): boolean {
  return callId.startsWith("eng_");
}

export function readEngineTestState(value: Json | null | undefined): EngineTestState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const status = v.status === "live" || v.status === "ended" ? v.status : v.status === "ringing" ? "ringing" : null;
  if (!status) return null;
  const transcript: TranscriptLine[] = [];
  for (const line of Array.isArray(v.transcript) ? v.transcript : []) {
    const l = line as Record<string, unknown> | null;
    if (l && (l.role === "agent" || l.role === "caller") && typeof l.text === "string" && l.text.trim()) {
      transcript.push({ role: l.role, text: l.text.trim() });
    }
  }
  const seconds = Number(v.seconds);
  return {
    status,
    answered_at: typeof v.answered_at === "string" ? v.answered_at : null,
    seconds: v.seconds != null && Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : null,
    transcript,
    end_reason: typeof v.end_reason === "string" ? v.end_reason : null,
    connected: v.connected === true,
  };
}
