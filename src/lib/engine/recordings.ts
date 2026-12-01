/**
 * Engine call recordings, kept in the private call-recordings bucket (phase 48) by business, as
 * Ogg Opus from LiveKit's recorder: both sides of the call. The worker uploads each through a
 * signed link (/api/engine/calls/recording), and the Calls page plays them through
 * /api/calls/[id]/recording, which checks the call is the viewer's. Cartesia keeps its own.
 */

export const RECORDINGS_BUCKET = "call-recordings";

const CALL_ID = /^eng_[0-9a-f-]{36}$/;

export function recordingPath(businessId: string, callId: string): string | null {
  return CALL_ID.test(callId) ? `${businessId}/${callId}.ogg` : null;
}
