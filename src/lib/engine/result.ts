/**
 * What our engine reports when a call ends, and its mapping onto the platform's CallResult, the
 * same one Cartesia's webhook produces (src/lib/cartesia/webhook.ts). voice-agent/runtime/dispatch.py
 * writes this shape.
 */

import type { CallTranscriptTurn } from "@/lib/database.types";
import type { CallDetails } from "@/lib/voice/call-details";
import type { CallResult } from "@/lib/voice/call-result";
import { averageReply } from "@/lib/voice/reply-times";

const STATUSES = ["connected", "no_answer", "busy", "failed"] as const;

export type EngineCallReport = {
  call_id: string;
  /**
   * "test" is a Studio test call and "talk" a talk in the browser (both studio_test_calls), not a
   * lead's. "inbound" is a call the customer made to our number, saved as a lead's.
   */
  kind: "lead" | "inbound" | "test" | "talk";
  employee_id: string;
  status: (typeof STATUSES)[number];
  /** One of call-details.ts's END_REASONS keys, e.g. "client_hangup", "dial_busy". */
  end_reason: string;
  error: string | null;
  channel: "phone" | "web";
  to: string | null;
  /** The number the customer saw the call come from (the trunk's), once it was answered. */
  from: string | null;
  dialled_at: string;
  answered_at: string | null;
  ended_at: string;
  /** Times are seconds from the answer, as Cartesia's are from the call's start. */
  transcript: { role: "agent" | "user"; text: string; start: number; end: number; interrupted?: boolean }[];
  has_recording: boolean;
  /** Which listening service and model took the call, for comparing them (docs/10). */
  stt: string | null;
  llm: string | null;
  /**
   * The engine never reached the lead (no agent, a crash before dialling, a job queued while no
   * worker ran): the call should go out on Cartesia (engine/fallback.ts), with the job's variables.
   */
  retry_on_cartesia: boolean;
  variables: Record<string, string>;
};

/** The report, if `body` is one; null when something the mapping needs is missing. */
export function readEngineReport(body: unknown): EngineCallReport | null {
  if (!body || typeof body !== "object") return null;
  const r = body as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const status = STATUSES.find((s) => s === r.status);
  const callId = text(r.call_id);
  const employeeId = text(r.employee_id);
  const dialledAt = text(r.dialled_at);
  const endedAt = text(r.ended_at);
  if (!status || !callId || !employeeId || !dialledAt || !endedAt) return null;

  const turns = Array.isArray(r.transcript) ? r.transcript : [];
  const transcript: EngineCallReport["transcript"] = [];
  for (const turn of turns) {
    if (!turn || typeof turn !== "object") continue;
    const t = turn as Record<string, unknown>;
    const said = text(t.text);
    if ((t.role !== "agent" && t.role !== "user") || !said) continue;
    const start = Number(t.start);
    const end = Number(t.end);
    transcript.push({
      role: t.role,
      text: said,
      start: Number.isFinite(start) ? Math.max(0, start) : 0,
      end: Number.isFinite(end) ? Math.max(0, end) : 0,
      ...(t.interrupted === true ? { interrupted: true } : {}),
    });
  }

  const variables: Record<string, string> = {};
  if (r.variables && typeof r.variables === "object") {
    for (const [name, value] of Object.entries(r.variables as Record<string, unknown>)) {
      if (typeof value === "string") variables[name] = value;
    }
  }

  return {
    call_id: callId,
    kind: r.kind === "test" || r.kind === "talk" || r.kind === "inbound" ? r.kind : "lead",
    employee_id: employeeId,
    status,
    end_reason: text(r.end_reason) ?? "",
    error: text(r.error)?.slice(0, 500) ?? null,
    channel: r.channel === "web" ? "web" : "phone",
    to: text(r.to),
    from: text(r.from),
    dialled_at: dialledAt,
    answered_at: text(r.answered_at),
    ended_at: endedAt,
    transcript,
    has_recording: r.has_recording === true,
    stt: text(r.stt),
    llm: text(r.llm),
    // Only a call nobody answered: one that rang through is the lead's answer, not the engine's fault.
    // Never one the customer made: Cartesia would ring them back.
    retry_on_cartesia: r.retry_on_cartesia === true && !text(r.answered_at) && r.kind !== "inbound",
    variables,
  };
}

/** A finished engine call in our own terms, for recordCallResult. */
export function engineCallResult(report: EngineCallReport): CallResult {
  const transcript: CallTranscriptTurn[] = report.transcript.map((turn) => ({
    role: turn.role,
    en_text: turn.text,
    at: Math.round(turn.start),
    start: centiseconds(turn.start),
    end: centiseconds(turn.end),
  }));
  // A call the caller spoke on was reached, whatever ended it. One answered but silent until the
  // agent gave up wasn't, as Cartesia reports it: not charged, the lead unreachable, a campaign retries.
  const customerSpoke = transcript.some((turn) => turn.role === "user");
  const status =
    report.status === "failed" && customerSpoke
      ? "connected"
      : report.status === "connected" && !customerSpoke && report.end_reason === "call_inactivity"
        ? "failed"
        : report.status;

  const answered = Date.parse(report.answered_at ?? "");
  const ended = Date.parse(report.ended_at);
  // Only a connected call is billed, so only its length is kept: from the answer, as Cartesia's.
  const duration = status === "connected" && answered && ended ? Math.max(0, Math.round((ended - answered) / 1000)) : null;

  const agentReply = averageReply(transcript, "agent");
  const details: CallDetails = {
    endReason: report.end_reason || null,
    errorMessage: report.error,
    channel: report.channel,
    from: report.channel === "web" ? "Browser" : report.from,
    to: report.to,
    avgResponseMs: agentReply === null ? null : Math.round(agentReply * 1000),
    turns: transcript.length,
    interruptions: report.transcript.filter((turn) => turn.role === "agent" && turn.interrupted).length,
    hasRecording: report.has_recording,
  };

  return {
    status,
    duration,
    failureReason: status === "connected" ? null : report.error || report.end_reason || null,
    interactionId: report.call_id,
    transcript: transcript.length ? transcript : null,
    finalVariables: null,
    details,
    startedAt: report.answered_at ?? report.dialled_at,
    aiEmployeeId: report.employee_id,
  };
}

function centiseconds(seconds: number): number {
  return Math.max(0, Math.round(seconds * 100) / 100);
}
