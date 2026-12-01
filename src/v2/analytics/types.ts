/**
 * The call rows the Monitor pages work from. The server page flattens leads and their call
 * attempts into these plain objects; the client views filter, bucket and chart them.
 */

export type CallStatus = "dispatched" | "connected" | "no_answer" | "busy" | "failed";

export type TranscriptTurn = { role: "agent" | "user"; text: string; english: string | null; start: number | null; end: number | null };

export type CallRow = {
  id: string;
  attemptId: string;
  interactionId: string | null;
  leadId: string;
  leadName: string;
  phone: string;
  source: string;
  agentId: string | null;
  agentName: string;
  campaign: string | null;
  callType: "Outbound" | "Inbound";
  status: CallStatus;
  duration: number;
  failureReason: string | null;
  outcome: string | null;
  sentiment: "positive" | "neutral" | "negative" | null;
  summary: string | null;
  topics: string[];
  unanswered: string[];
  captured: Array<{ label: string; value: string }>;
  visitRequested: boolean;
  latencyMs: number | null;
  turns: TranscriptTurn[];
  createdAt: string;
};

export type AgentOption = { id: string; name: string };

export type AnalyticsData = {
  businessName: string;
  agents: AgentOption[];
  campaigns: string[];
  calls: CallRow[];
};

export const OUTCOME_LABELS: Record<string, string> = {
  interested: "Interested",
  not_interested: "Not interested",
  callback_requested: "Callback requested",
  wrong_number: "Wrong number",
  no_answer: "No answer",
  unclear: "Unclear",
};

export const STATUS_LABELS: Record<CallStatus, string> = {
  dispatched: "Dialing",
  connected: "Connected",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
};

/** Calls picked up but shorter than this count as short calls. */
export const SHORT_CALL_SECONDS = 20;

/** "00:00" style: minutes and seconds, as the reference's Avg call duration tile. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function endTime(call: CallRow): string {
  return new Date(Date.parse(call.createdAt) + call.duration * 1000).toISOString();
}

const DATE_TIME = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });

export function dateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}
