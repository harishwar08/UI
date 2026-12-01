/**
 * The owner's checked number: one they proved is theirs, as we ring it once and read out a 6-digit
 * code that they type back. The Numbers page's "Test my number" rings it, and the Studio offers it
 * as a transfer number. Studio test calls don't need it: since 30 Oct they ring whatever number the
 * owner types (test-call.ts). Code calls are capped per business a day and per number across all
 * businesses, so they can't be used to keep ringing someone else's phone. Transfer numbers are
 * checked the same way (transfer-numbers.ts), with the code call and its caps from here.
 */

import { createHash, randomInt } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { placeCartesiaCall } from "@/lib/cartesia/client";
import type { CodeCheck, Database } from "@/lib/database.types";
import { formatE164PhoneNumber } from "@/lib/phone";
import { DEFAULT_VOICE_ID } from "@/lib/studio/agent-config";
import { COMPILE_LIMITS, STUDIO_MODEL_ID } from "@/lib/studio/compile";
import { cartesiaStudioProvider } from "@/lib/studio/providers/cartesia";
import type { CompiledAgentConfig, StudioProvider } from "@/lib/studio/providers/types";
import { serviceAgentId } from "@/lib/studio/service-agents";
import { maskedPhone } from "@/lib/studio/transfer-rules";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { isMissingFunction } from "@/lib/supabase/rpc";
import { nativeVoiceFor } from "@/lib/studio/voice-library";

type AdminClient = SupabaseClient<Database>;

export const CODE_MINUTES = 10;
export const CODE_DIGITS = 6;
const MAX_TRIES = 5;
// Code calls one number may get in a day, whichever businesses ask.
const CALLS_PER_NUMBER = 3;
const PHONE_CODE_AGENT = "phone_code";

export type TestPhone = { phone: string; verified: boolean };

/** An Indian mobile number in E.164, or null. Test calls go out on an Indian line. */
export function indianMobile(input: string): string | null {
  const phone = formatE164PhoneNumber(input.trim().replace(/^91(?=[6-9]\d{9}$)/, "+91"));
  return /^\+91[6-9]\d{9}$/.test(phone) ? phone : null;
}

export { maskedPhone };

export function hashCode(userId: string, code: string): string {
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

/** A new 6-digit code to read out. Six, as a checked number stays checked: guessing must not pay. */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(CODE_DIGITS, "0");
}

/** What the code call says: the digits one by one, twice, so they can be written down. */
export function codeMessage(code: string, purpose = "checks your phone number for test calls"): string {
  const digits = code.split("").join(", ");
  return `Hello. This call ${purpose}. Your code is ${digits}. Once more: ${digits}. Goodbye.`;
}

export function phoneCodeAgentConfig(voiceId: string): CompiledAgentConfig {
  return {
    instructions: [
      "You make one short automated call that reads out a code for checking a phone number. Your opening line has already said the code.",
      "If the person says anything, repeat the code from your opening line once, slowly, then say goodbye and end the call. Never say anything else and never answer questions.",
    ].join("\n\n"),
    initial_message: "{{code_message}}",
    model: { id: STUDIO_MODEL_ID, fallback_strategy: { type: "auto" }, temperature: 0, max_output_tokens: null },
    language: { primary: "en", additional: [] },
    audio: { input: { noise_suppression: "auto", keyterms: [] }, output: { voice_id: voiceId, speed: 0.9, volume: 1, pronunciation_dictionary_id: null, background_sound: null } },
    tools: [],
    system_tools: { end_call: {}, send_dtmf: null, skip_turn: null, voicemail_detection: null, transfer_to_number: null },
    timezone: "Asia/Kolkata",
    // Ends soon after a silent listener: Cartesia allows no less than this.
    turn: { inactivity_check_in_secs: null, inactivity_end_call_secs: COMPILE_LIMITS.endCall.min },
    dynamic_variable_placeholders: { code_message: codeMessage("123456") },
    speculative_generation: false,
    prompt_optimization: false,
  };
}

/** The platform's own agent that reads out codes, made the first time one is needed. */
export async function phoneCodeAgentId(supabase: AdminClient, provider: StudioProvider = cartesiaStudioProvider(supabase)): Promise<string> {
  return serviceAgentId(
    supabase,
    PHONE_CODE_AGENT,
    {
      name: "Platform · phone code",
      description: "Reads out the code that checks an owner's number for Studio test calls. Made and used by the platform.",
      config: async () => phoneCodeAgentConfig((await nativeVoiceFor("en")) ?? DEFAULT_VOICE_ID),
    },
    provider
  );
}

export async function readTestPhone(supabase: AdminClient, userId: string): Promise<TestPhone | null> {
  const { data } = await supabase.from("studio_test_phones").select("phone, verified_at").eq("user_id", userId).maybeSingle();
  return data ? { phone: data.phone, verified: !!data.verified_at } : null;
}

/** The number this login's last Studio test call rang, for the panel to offer again. */
export async function lastTestCallNumber(supabase: AdminClient, userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("studio_test_calls")
    .select("phone")
    .eq("user_id", userId)
    .eq("kind", "test_call")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.phone || null;
}

export type CodeResult = { ok: true } | { ok: false; error: string; status: number };
type Result = CodeResult;

const NOT_NOW: CodeResult = { ok: false, error: "Couldn't send a code just now. Try again in a moment.", status: 503 };
// Before phase 37 is pushed there's nowhere to keep the number or its code; trying again won't help.
const NOT_SET_UP: CodeResult = { ok: false, error: "Test calls aren't set up on the platform yet.", status: 503 };

function missingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/**
 * Takes one of the number's code calls for today, whichever business asks. It is counted in
 * one statement before the call is placed (phase 40), so requests sent at once can't share a
 * count; before phase 40 the calls already placed are counted instead.
 */
export async function takeNumberCall(supabase: AdminClient, phone: string, now = new Date()): Promise<CodeResult> {
  const full: CodeResult = { ok: false, error: "This number has had all the code calls it can get today. Try again tomorrow.", status: 429 };
  const { data, error } = await supabase.rpc("take_phone_code", { p_phone: phone, p_limit: CALLS_PER_NUMBER });
  if (!error) return data === true ? { ok: true } : full;
  if (!isMissingFunction(error)) {
    console.error(`[Studio] couldn't count code calls to ${maskedPhone(phone)}: ${error.message}`);
    return NOT_NOW;
  }
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await supabase
    .from("studio_test_calls")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone)
    .eq("kind", "phone_code")
    .gte("created_at", since);
  if (countError) return missingTable(countError) ? NOT_SET_UP : NOT_NOW;
  return (count ?? 0) >= CALLS_PER_NUMBER ? full : { ok: true };
}

/** Rings `phone` from the platform's code agent and reads out `message`, and records the call. */
export async function placeCodeCall(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  phone: string,
  message: string
): Promise<CodeResult> {
  let agentId: string;
  try {
    agentId = await phoneCodeAgentId(supabase);
  } catch (err) {
    console.error(`[Studio] no phone-code agent: ${(err as Error).message}`);
    return { ok: false, error: "Couldn't place the code call just now. Try again in a moment.", status: 502 };
  }
  const call = await placeCartesiaCall({ toNumber: phone, agentId, variables: { code_message: message } });
  if (!call.success) {
    console.error(`[Studio] code call to ${maskedPhone(phone)} failed: ${call.error}`);
    return { ok: false, error: "Couldn't place the code call just now. Try again in a moment.", status: 502 };
  }
  await supabase.from("studio_test_calls").insert({ business_id: owner.businessId, user_id: owner.userId, kind: "phone_code", phone, provider_call_id: call.callId });
  return { ok: true };
}

/** What a database code check answered, in words for the owner. */
export function codeCheckResult(check: CodeCheck | undefined): CodeResult {
  switch (check?.result) {
    case "ok":
      return { ok: true };
    case "wrong": {
      const left = Math.max(0, MAX_TRIES - check.tries);
      return { ok: false, error: left ? `That's not the code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.", status: 400 };
    }
    case "expired":
      return { ok: false, error: "That code has expired. Ask for a new one.", status: 400 };
    case "too_many":
      return { ok: false, error: "Too many wrong codes. Ask for a new one.", status: 429 };
    case "no_code":
      return { ok: false, error: "Ask for a code first.", status: 400 };
    default:
      return { ok: false, error: "Couldn't check the code just now. Try again.", status: 503 };
  }
}

/** The 6 digits typed back, or null. */
export function typedCode(input: string): string | null {
  const code = input.replace(/\D/g, "");
  return code.length === CODE_DIGITS ? code : null;
}

/** Rings `input` and reads out a new code for it. The number counts as checked only once the code comes back. */
export async function sendPhoneCode(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  input: string,
  now = new Date()
): Promise<Result> {
  const phone = indianMobile(input);
  if (!phone) return { ok: false, error: "Enter an Indian mobile number, like 98765 43210.", status: 400 };

  // The business's allowance first: a request it refuses must not use up one of the number's calls.
  const use = await takeStudioUse(supabase, owner.businessId, "phone_code");
  if (use !== "ok") return { ok: false, ...refusalFor("phone_code", use) };
  const perNumber = await takeNumberCall(supabase, phone, now);
  if (!perNumber.ok) return perNumber;

  const code = newCode();
  const { error: saveError } = await supabase.from("studio_test_phones").upsert({
    user_id: owner.userId,
    business_id: owner.businessId,
    phone,
    verified_at: null,
    code_hash: hashCode(owner.userId, code),
    code_expires_at: new Date(now.getTime() + CODE_MINUTES * 60 * 1000).toISOString(),
    code_tries: 0,
    updated_at: now.toISOString(),
  });
  if (saveError) {
    console.error(`[Studio] couldn't save the code for ${maskedPhone(phone)}: ${saveError.message}`);
    return missingTable(saveError) ? NOT_SET_UP : NOT_NOW;
  }

  return placeCodeCall(supabase, owner, phone, codeMessage(code));
}

/**
 * Checks the code typed back; five wrong tries end it, and an expired one needs a new call. The
 * database counts each try as it checks it (phase 40), so guesses sent at once can't get past
 * five; before phase 40 the count is read and written here.
 */
export async function verifyPhoneCode(supabase: AdminClient, userId: string, input: string, now = new Date()): Promise<Result> {
  const code = typedCode(input);
  if (!code) return { ok: false, error: "Enter the 6-digit code from the call.", status: 400 };

  const { data: checked, error: checkError } = await supabase.rpc("check_test_phone_code", { p_user_id: userId, p_hash: hashCode(userId, code) });
  if (!checkError) return codeCheckResult(checked?.[0]);
  if (!isMissingFunction(checkError)) {
    console.error(`[Studio] couldn't check a test-phone code: ${checkError.message}`);
    return codeCheckResult(undefined);
  }

  const { data: row } = await supabase.from("studio_test_phones").select("*").eq("user_id", userId).maybeSingle();
  if (!row?.code_hash || !row.code_expires_at) return { ok: false, error: "Ask for a code first.", status: 400 };
  if (Date.parse(row.code_expires_at) < now.getTime()) return { ok: false, error: "That code has expired. Ask for a new one.", status: 400 };
  if (row.code_tries >= MAX_TRIES) return { ok: false, error: "Too many wrong codes. Ask for a new one.", status: 429 };

  if (row.code_hash !== hashCode(userId, code)) {
    await supabase.from("studio_test_phones").update({ code_tries: row.code_tries + 1 }).eq("user_id", userId).eq("code_hash", row.code_hash);
    const left = MAX_TRIES - row.code_tries - 1;
    return { ok: false, error: left ? `That's not the code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.", status: 400 };
  }

  const { error } = await supabase
    .from("studio_test_phones")
    .update({ verified_at: now.toISOString(), code_hash: null, code_expires_at: null, code_tries: 0, updated_at: now.toISOString() })
    .eq("user_id", userId)
    .eq("code_hash", row.code_hash);
  if (error) return { ok: false, error: "Couldn't save that just now. Try again.", status: 503 };
  return { ok: true };
}
