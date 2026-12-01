/**
 * Places a call on our own engine: a LiveKit agent dispatch into a room named after the call.
 * The worker (voice-agent/agent.py) takes the job, fetches the agent from /api/engine/agent,
 * dials the number through the Vobiz trunk, or the trunk of the business's own number (or, for a
 * talk, waits for the owner's browser to join), and reports back to /api/engine/calls/result.
 */

import { randomUUID } from "crypto";

import { AccessToken, AgentDispatchClient, TrackSource } from "livekit-server-sdk";

/** What the worker reads from the job; voice-agent/runtime/dispatch.py reads the same keys. */
export type EngineJob = {
  engine: 1;
  call_id: string;
  /** "talk" is the Studio's talk in the browser: the owner joins the room instead of a phone. */
  kind: "lead" | "test" | "talk";
  employee_id: string;
  /** Empty for a talk. */
  phone_number: string;
  /** The lead's details, filled into the agent's {{variables}} by the worker. */
  variables: Record<string, string>;
  /** When the platform asked, in ms: a job nobody took for a while is dropped, not dialled late. */
  requested_at: number;
  /** The LiveKit trunk of the business's own number to call from (numbers/lines.ts); the platform's number without one. */
  trunk_id?: string;
};

/**
 * "Test my number" (numbers/test.ts): the worker rings the owner's phone through the number's
 * trunk, says `line` when they answer, hangs up, and reports to /api/engine/numbers/test.
 */
export type NumberTestJob = {
  engine: 1;
  kind: "number_test";
  call_id: string;
  trunk_id: string;
  phone_number: string;
  line: string;
  voice_id: string;
  requested_at: number;
};

// The name the worker registers under; settings.py's AGENT_NAME.
const DEFAULT_AGENT_NAME = "priya-test";

export function engineAgentName(): string {
  return process.env.ENGINE_AGENT_NAME?.trim() || DEFAULT_AGENT_NAME;
}

/** A new engine call's id. It doubles as its room's name, so a room in LiveKit's dashboard names its call. */
export function newEngineCallId(): string {
  return `eng_${randomUUID()}`;
}

export async function placeEngineCall(call: {
  employeeId: string;
  toNumber: string;
  variables: Record<string, string>;
  kind?: EngineJob["kind"];
  /** For a call whose row must be saved before the worker can ask for it (a Studio test call). */
  callId?: string;
  /** The trunk of the business's own number the call goes out from. */
  trunkId?: string;
}): Promise<{ success: true; callId: string } | { success: false; error: string }> {
  const callId = call.callId ?? newEngineCallId();
  const job: EngineJob = {
    engine: 1,
    call_id: callId,
    kind: call.kind ?? "lead",
    employee_id: call.employeeId,
    phone_number: call.toNumber,
    variables: call.variables,
    requested_at: Date.now(),
    ...(call.trunkId ? { trunk_id: call.trunkId } : {}),
  };
  return dispatchJob(callId, job);
}

/** Sends "Test my number"'s call to the worker; the room is named after the test, as for any call. */
export async function placeNumberTest(test: Omit<NumberTestJob, "engine" | "kind" | "requested_at">) {
  return dispatchJob(test.call_id, { engine: 1, kind: "number_test", ...test, requested_at: Date.now() });
}

async function dispatchJob(callId: string, job: EngineJob | NumberTestJob): Promise<{ success: true; callId: string } | { success: false; error: string }> {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  // classifyCallError reads "<NAME> is not set" as a settings problem.
  if (!url) return { success: false, error: "LIVEKIT_URL is not set" };
  if (!key || !secret) return { success: false, error: "LIVEKIT_API_KEY is not set" };
  try {
    const client = new AgentDispatchClient(url, key, secret);
    await client.createDispatch(callId, engineAgentName(), { metadata: JSON.stringify(job) });
  } catch (err) {
    return { success: false, error: `Could not reach our voice engine: ${(err as Error).message}` };
  }
  return { success: true, callId };
}

/** How long the browser has to join a talk's room with its token; the worker gives up a little later. */
export const TALK_JOIN_SECONDS = 60;

/**
 * The browser's ticket into one talk's room: it can join that room only, publish only its
 * microphone, and hear the agent. Unlike Cartesia's access token it opens nothing else.
 */
export async function engineTalkToken(callId: string, identity: string): Promise<{ url: string; token: string } | null> {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !key || !secret) return null;
  const token = new AccessToken(key, secret, { identity, ttl: TALK_JOIN_SECONDS });
  token.addGrant({
    room: callId,
    roomJoin: true,
    roomCreate: false,
    canSubscribe: true,
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE],
    canPublishData: false,
    canUpdateOwnMetadata: false,
  });
  return { url, token: await token.toJwt() };
}
