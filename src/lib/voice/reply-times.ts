import type { CallTranscriptTurn } from "@/lib/database.types";

// Nobody answers this fast (seconds): a gap this small means the provider closed the turn before
// at the moment this one began (it does when the customer cuts in, and on some calls every time),
// which says nothing about how long the reply took.
const SAME_INSTANT = 0.05;

/**
 * How long each speaker took to answer the other, in seconds: from the end of the turn before to
 * the start of this one. Null when the turn before was the same speaker, the call was saved
 * without turn timings, or the timings can't tell; negative when this speaker started before the
 * other had finished.
 */
export function replyTimes(transcript: CallTranscriptTurn[]): (number | null)[] {
  return transcript.map((turn, i) => {
    const before = transcript[i - 1];
    if (!before || before.role === turn.role) return null;
    if (typeof turn.start !== "number" || typeof before.end !== "number") return null;
    const gap = turn.start - before.end;
    return Math.abs(gap) < SAME_INSTANT ? null : Math.round(gap * 100) / 100;
  });
}

/** One speaker's average reply time in seconds, leaving out the times they talked over the other. */
export function averageReply(transcript: CallTranscriptTurn[], role: CallTranscriptTurn["role"]): number | null {
  const times = replyTimes(transcript).filter(
    (time, i): time is number => time !== null && time >= 0 && transcript[i].role === role
  );
  return times.length ? times.reduce((sum, time) => sum + time, 0) / times.length : null;
}

/** "replied in 1.2 s", or "talked over" for a reply that started before the other speaker had finished. */
export function replyLabel(seconds: number): string {
  return seconds < 0 ? "talked over" : `replied in ${seconds.toFixed(1)} s`;
}
