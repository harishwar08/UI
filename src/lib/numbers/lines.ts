/**
 * Lines on a business's own numbers (docs/11): a number carries as many calls at once as it has
 * channels, and a call takes one of them from just before it dials until its result comes in.
 * An agent uses the numbers given to it, or, with none, the business's numbers given to no agent.
 * An agent with neither calls from the platform's number, in a business allowed it
 * (businesses.uses_platform_number, phase 58), which an admin switches on per account at /admin.
 * Accounts made before the public launch have it on (phase 61); new sign-ups start with it off
 * (onboarding.ts), so they test from the platform's number but wait for one of their own to call
 * leads or go live.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { isMissingColumn, isMissingFunction, isMissingTable } from "@/lib/supabase/rpc";

type AdminClient = SupabaseClient<Database>;

// A line whose call never reported back (its worker died) frees up after this. Longer than any call.
export const LINE_HOLD_MINUTES = 40;

export type LinePick =
  | { kind: "own"; phoneNumberId: string; number: string; trunkId: string }
  // Every line the agent may use is on a call; the call waits for one.
  | { kind: "busy" }
  // The agent's numbers are paused for unpaid rent; its calls wait for a top-up.
  | { kind: "paused" }
  // No number of the business's own for this agent: the platform's number.
  | { kind: "platform" }
  // No number of its own, and the business isn't one allowed the platform's number.
  | { kind: "none" };

export const LINES_BUSY = "All your phone lines are on calls. This call goes out as soon as one is free.";
export const NUMBERS_PAUSED = "Your phone numbers are paused until you add credits. Calls wait until then.";
export const NO_NUMBER = "Calls need a phone number of your own. Buy or connect one under Phone numbers, then call again.";
export const NO_NUMBER_TO_GO_LIVE =
  "Your agent needs a phone number of its own before it goes live. Buy or connect one under Phone numbers. Until then, test it with Call my phone or Talk in browser.";

/**
 * Whether the business may call from the platform's number. Until phase 58 is pushed every
 * business may, as before; a read that fails otherwise says no, so the number stays ours.
 */
export async function mayUsePlatformNumber(supabase: AdminClient, businessId: string): Promise<boolean> {
  const { data, error } = await supabase.from("businesses").select("uses_platform_number").eq("id", businessId).maybeSingle();
  if (isMissingColumn(error)) return true;
  if (error) {
    console.error(`[Numbers] couldn't read whether ${businessId} may use the platform's number: ${error.message}`);
    return false;
  }
  return data?.uses_platform_number === true;
}

/** The numbers an agent's calls use: those given to it, or with none, the business's given to no agent; null when neither. */
function agentNumbers<T extends { ai_employee_id: string | null }>(numbers: T[], employeeId: string | null): T[] | null {
  const own = numbers.filter((n) => employeeId && n.ai_employee_id === employeeId);
  if (own.length) return own;
  const shared = numbers.filter((n) => !n.ai_employee_id);
  return shared.length ? shared : null;
}

/** Where an agent's lead calls go out from, for its Overview. "unread": the numbers couldn't be read just now. */
export type CallingNumber = { kind: "own"; numbers: string[]; paused: boolean } | { kind: "platform" } | { kind: "none" } | { kind: "unread" };

export async function callingNumber(supabase: AdminClient, businessId: string, employeeId: string): Promise<CallingNumber> {
  const { data, error } = await supabase
    .from("phone_numbers")
    .select("number, ai_employee_id, status")
    .eq("business_id", businessId)
    .in("status", ["active", "paused"])
    .not("livekit_trunk_id", "is", null);
  // Before phase 52 no business has a number of its own.
  if (error && !isMissingTable(error)) {
    console.error(`[Numbers] couldn't read the numbers of ${businessId}: ${error.message}`);
    return { kind: "unread" };
  }
  const mine = agentNumbers(data ?? [], employeeId);
  if (mine) {
    const active = mine.filter((n) => n.status === "active");
    return { kind: "own", numbers: (active.length ? active : mine).map((n) => n.number), paused: !active.length };
  }
  return (await mayUsePlatformNumber(supabase, businessId)) ? { kind: "platform" } : { kind: "none" };
}

/** Whether the agent's calls have a number to go out from: one of the business's own, or the platform's where allowed. */
export async function hasCallingNumber(supabase: AdminClient, businessId: string, employeeId: string | null): Promise<boolean> {
  return (await freeLines(supabase, businessId, employeeId)) !== null || (await mayUsePlatformNumber(supabase, businessId));
}

/** Takes a line on one of the agent's numbers for call `callId`, which must be released with releaseLine. */
export async function takeLine(supabase: AdminClient, businessId: string, employeeId: string | null, callId: string): Promise<LinePick> {
  const { data, error } = await supabase.rpc("take_number_line", {
    p_business_id: businessId,
    p_employee_id: employeeId,
    p_call_id: callId,
    p_hold_minutes: LINE_HOLD_MINUTES,
  });
  const platform = async (): Promise<LinePick> => ((await mayUsePlatformNumber(supabase, businessId)) ? { kind: "platform" } : { kind: "none" });
  // Until phase 52 is pushed no business has a number of its own.
  if (isMissingFunction(error)) return platform();
  if (error) {
    // The call still goes out, from the platform's number where allowed, rather than not at all.
    console.error(`[Numbers] couldn't take a line for ${businessId}: ${error.message}`);
    return platform();
  }
  const row = data?.[0];
  if (row?.result === "ok" && row.phone_number_id && row.number && row.livekit_trunk_id) {
    return { kind: "own", phoneNumberId: row.phone_number_id, number: row.number, trunkId: row.livekit_trunk_id };
  }
  if (row?.result === "busy") return { kind: "busy" };
  if (row?.result === "paused") return { kind: "paused" };
  return platform();
}

/** Frees the call's line, if it had one; safe to call for any call, more than once. */
export async function releaseLine(supabase: AdminClient, callId: string): Promise<void> {
  const { error } = await supabase
    .from("phone_number_lines")
    .update({ released_at: new Date().toISOString() })
    .eq("call_id", callId)
    .is("released_at", null);
  // Before phase 52 there are no lines to free.
  if (error && !isMissingTable(error)) console.warn(`[Numbers] couldn't free the line of ${callId}: ${error.message}`);
}

/**
 * The lines an agent's calls may use right now, or null when it has no number of the business's
 * own (its calls go out from the platform's number, limited by the plan instead).
 */
export async function freeLines(supabase: AdminClient, businessId: string, employeeId: string | null): Promise<number | null> {
  const { data: numbers, error } = await supabase
    .from("phone_numbers")
    .select("id, ai_employee_id, channels, status")
    .eq("business_id", businessId)
    .in("status", ["active", "paused"])
    .not("livekit_trunk_id", "is", null);
  if (error || !numbers?.length) return null;
  const mine = agentNumbers(numbers, employeeId);
  if (!mine) return null;
  const usable = mine.filter((n) => n.status === "active");
  if (!usable.length) return 0;

  const { data: open } = await supabase
    .from("phone_number_lines")
    .select("phone_number_id")
    .in("phone_number_id", usable.map((n) => n.id))
    .is("released_at", null)
    .gt("taken_at", new Date(Date.now() - LINE_HOLD_MINUTES * 60_000).toISOString());
  const used = new Map<string, number>();
  for (const line of open ?? []) used.set(line.phone_number_id, (used.get(line.phone_number_id) ?? 0) + 1);
  return usable.reduce((free, n) => free + Math.max(0, n.channels - (used.get(n.id) ?? 0)), 0);
}
