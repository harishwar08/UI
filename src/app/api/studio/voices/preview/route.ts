import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { LIMITS, STUDIO_LANGUAGES, type StudioLanguage } from "@/lib/studio/agent-config";
import { withSampleValues } from "@/lib/studio/compile";
import { studioAccess } from "@/lib/studio/load";
import { sayAsIn } from "@/lib/studio/pronunciation-rules";
import { listPronunciations } from "@/lib/studio/pronunciations";
import { publishedVoiceId } from "@/lib/studio/publish";
import { voiceAllowed, voiceProblem } from "@/lib/studio/voice-access";
import { introLine, speakSample } from "@/lib/studio/voice-library";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_CHARS = 300;
// Each sample is billed by Cartesia, so one person gets a few a minute. Per server instance.
const WINDOW_MS = 60_000;
const PER_WINDOW = 12;
const recent = new Map<string, number[]>();

function clamp(value: unknown, range: { min: number; max: number }): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : 1;
}

function allowed(userId: string): boolean {
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= PER_WINDOW) return false;
  recent.set(userId, [...times, now]);
  return true;
}

/**
 * POST { agent, voiceId, language, speed, volume, text?, name? }: an MP3 of the voice saying `text`, such as the
 * agent's opening line (unsaved edits included, with sample names in its {{variables}}) or a word's "say it as".
 * Without text it's the voice's five-second hello (introLine), which may say the agent `name` (the draft's, unsaved
 * or not) but never the business's. Either way the business's words are said as set.
 */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const body = await request.json().catch(() => null);
  const agent = typeof body?.agent === "string" ? body.agent : "";
  const businessId = await studioAccess(supabase, session, agent);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const voiceId = typeof body.voiceId === "string" && /^[\w-]{6,64}$/.test(body.voiceId) ? body.voiceId : null;
  const language = STUDIO_LANGUAGES.find((l) => l.code === body.language)?.code as StudioLanguage | undefined;
  if (!voiceId || !language) return NextResponse.json({ error: "Pick a voice first." }, { status: 400 });
  if (!allowed(session.userId)) return NextResponse.json({ error: "That's a lot of samples at once. Wait a minute and try again." }, { status: 429 });
  // A recording the owner is still deciding on can be heard before it's kept.
  const { data: row } = await supabase.from("agent_configs").select("published").eq("ai_employee_id", agent).maybeSingle();
  const voice = await voiceAllowed(supabase, businessId, voiceId, { already: row ? publishedVoiceId(row) : null, pending: true });
  if (!voice.ok) return NextResponse.json({ error: voiceProblem(voice) }, { status: voice.reason === "unreadable" ? 503 : 403 });

  const [{ data: business }, words] = await Promise.all([
    supabase.from("businesses").select("name, industry").eq("id", businessId).maybeSingle(),
    listPronunciations(supabase, businessId),
  ]);
  // Said the way the business set its words, as its dictionary will on calls.
  const written = typeof body.text === "string" ? withSampleValues(body.text, business ?? { name: "", industry: null }).trim() : "";
  const hello = introLine(language, typeof body.name === "string" ? body.name.slice(0, 200) : "");
  const text = sayAsIn(written || hello, words ?? []).trim().slice(0, MAX_CHARS);

  try {
    const audio = await speakSample(voiceId, text, language, { speed: clamp(body.speed, LIMITS.speed), volume: clamp(body.volume, LIMITS.volume) });
    return new NextResponse(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[studio] voice sample failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not play this voice. Try again in a moment." }, { status: 502 });
  }
}
