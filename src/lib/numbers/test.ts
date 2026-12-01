/**
 * "Test my number": our engine rings the owner's own phone from the number, through its trunk,
 * and says a short line when they answer (voice-agent/agent.py, run_number_test). An answered
 * call proves the phone company took the login and lets calls go out from the number, so the
 * number goes live ("active"): agents call from it, and calls to it ring the engine (trunks.ts,
 * saveNumberIncoming). Only the owner's checked test phone is rung (the Studio's,
 * studio/test-phone.ts), a few times a day.
 */

import { randomUUID } from "crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PhoneNumber } from "@/lib/database.types";
import { placeNumberTest } from "@/lib/engine/dispatch";
import { numberView, type NumberView } from "@/lib/numbers/numbers";
import { saveNumberIncoming } from "@/lib/numbers/trunks";
import { DEFAULT_VOICE_ID } from "@/lib/studio/agent-config";
import { readTestPhone } from "@/lib/studio/test-phone";
import { refusalFor, takeStudioUse } from "@/lib/studio/usage";

type AdminClient = SupabaseClient<Database>;

const TEST_LINE = "Hello! This is a test call from your own phone number. It's connected, and your AI agent can now call from it. You can hang up now.";

export type TestStart = { ok: true; number: NumberView } | { ok: false; error: string; status: number; needsPhone?: boolean };

export async function startNumberTest(supabase: AdminClient, owner: { businessId: string; userId: string }, row: PhoneNumber): Promise<TestStart> {
  if (!row.livekit_trunk_id) return { ok: false, error: "This number isn't set up on our voice engine. Save its details again.", status: 409 };
  if (row.test_status === "calling" && row.tested_at && Date.now() - Date.parse(row.tested_at) < 60_000) {
    return { ok: false, error: "A test call is already ringing.", status: 409 };
  }
  const phone = await readTestPhone(supabase, owner.userId);
  if (!phone?.verified) return { ok: false, error: "First check the phone the test should ring.", status: 409, needsPhone: true };

  const use = await takeStudioUse(supabase, owner.businessId, "number_test");
  if (use !== "ok") return { ok: false, ...refusalFor("number_test", use) };

  const callId = `num_${randomUUID()}`;
  const started = new Date().toISOString();
  const { data: saved, error } = await supabase
    .from("phone_numbers")
    .update({ test_status: "calling", test_call_id: callId, test_error: null, tested_at: started, updated_at: started })
    .eq("id", row.id)
    .select("*")
    .single();
  if (error || !saved) return { ok: false, error: "Couldn't start the test. Try again.", status: 500 };

  const placed = await placeNumberTest({ call_id: callId, trunk_id: row.livekit_trunk_id, phone_number: phone.phone, line: TEST_LINE, voice_id: DEFAULT_VOICE_ID });
  if (!placed.success) {
    console.error(`[Numbers] test call for ${row.id} not placed: ${placed.error}`);
    const failed = { test_status: "failed" as const, test_error: "Our voice engine couldn't place the test call. Try again in a minute." };
    await supabase.from("phone_numbers").update(failed).eq("id", row.id).eq("test_call_id", callId);
    return { ok: true, number: numberView({ ...saved, ...failed }) };
  }
  return { ok: true, number: numberView(saved) };
}

/** What a failed test call says to the owner, from the SIP answer their phone company gave. */
function testError(sipStatus: string | null, error: string | null, status: string): string {
  if (status === "no_answer") return "Your phone rang but nobody answered. Pick up when it rings, then try again.";
  if (status === "busy") return "Your phone was busy or switched off. Try again when it's free.";
  if (sipStatus === "401" || sipStatus === "407" || sipStatus === "403") {
    return "Your phone company refused the login. Check the SIP username and password, and that calls from this number are allowed.";
  }
  if (sipStatus === "404" || sipStatus === "484") return "Your phone company didn't recognise the call. Check the SIP domain and the number.";
  // Seen on Vobiz: the call reached the mobile network, which refused it within seconds, as a
  // phone that blocks the caller does. The login worked.
  if (sipStatus === "400" || sipStatus === "603") {
    return "The call was refused before your phone rang. Your phone may be blocking calls from this number. Try ringing a different phone.";
  }
  if (sipStatus === "408" || (!sipStatus && /timed? ?out|unreachable|connect/i.test(error ?? ""))) {
    return "Couldn't reach your phone company's SIP domain. Check the address, and try TCP or UDP under Connection.";
  }
  if (sipStatus && sipStatus.startsWith("5")) return `Your phone company couldn't place the call (SIP ${sipStatus}). Try again, or ask them about calls from this number.`;
  return `The test call didn't go through${sipStatus ? ` (SIP ${sipStatus})` : ""}. Check the details and try again.`;
}

export type NumberTestReport = { call_id: string; status: string; sip_status: string | null; error: string | null };

export function readNumberTestReport(body: unknown): NumberTestReport | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.call_id !== "string" || !b.call_id.startsWith("num_") || typeof b.status !== "string") return null;
  return {
    call_id: b.call_id,
    status: b.status,
    sip_status: b.sip_status === null || b.sip_status === undefined ? null : String(b.sip_status),
    error: typeof b.error === "string" ? b.error.slice(0, 500) : null,
  };
}

/**
 * The worker's word on a test call: answered makes the number live. Answers false when no number
 * is waiting on that test (a newer test replaced it, or the number was removed).
 */
export async function finishNumberTest(supabase: AdminClient, report: NumberTestReport): Promise<boolean> {
  const { data: row } = await supabase.from("phone_numbers").select("*").eq("test_call_id", report.call_id).maybeSingle();
  if (!row) return false;
  const now = new Date().toISOString();
  if (report.status === "connected") {
    const { error } = await supabase
      .from("phone_numbers")
      .update({ test_status: "passed", test_error: null, tested_at: now, updated_at: now, status: row.status === "paused" ? "paused" : "active" })
      .eq("id", row.id)
      .eq("test_call_id", report.call_id);
    if (!error) {
      // Calls out work without it, so a failure here only leaves the number not ringing yet.
      const incoming = await saveNumberIncoming(row);
      if (!incoming.ok) console.warn(`[Numbers] ${row.id} is live without incoming calls: ${incoming.error}`);
      return true;
    }
    // 23505: another account has this number live already.
    const taken = error.code === "23505";
    await supabase
      .from("phone_numbers")
      .update({
        test_status: "failed",
        tested_at: now,
        test_error: taken ? "This number is already connected to another account. Contact us if it's yours." : "The call worked, but it couldn't be saved. Try again.",
      })
      .eq("id", row.id);
    return true;
  }
  if (report.error) console.warn(`[Numbers] test ${report.call_id} for ${row.id}: ${report.status}, SIP ${report.sip_status}: ${report.error}`);
  await supabase
    .from("phone_numbers")
    .update({ test_status: "failed", tested_at: now, updated_at: now, test_error: testError(report.sip_status, report.error, report.status) })
    .eq("id", row.id)
    .eq("test_call_id", report.call_id);
  return true;
}
