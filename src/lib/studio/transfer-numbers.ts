/**
 * Numbers a business's agents may transfer calls to (phase 40). Anyone can sign up, so a number
 * rings on a transfer only after someone at the business proved it answers: we ring it and read
 * out a 6-digit code, which they type back, with the same code call and caps as test phones
 * (test-phone.ts). A checked number belongs to the business, so any of its agents can use it,
 * and it stays checked until it's removed. The compiler only lets checked numbers ring.
 */

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import type { Database } from "@/lib/database.types";
import type { LiveAgentConfig } from "@/lib/studio/adopt";
import { sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { CartesiaStudioError, cartesiaStudioProvider } from "@/lib/studio/providers/cartesia";
import type { StudioProvider } from "@/lib/studio/providers/types";
import {
  CODE_MINUTES,
  codeCheckResult,
  codeMessage,
  newCode,
  placeCodeCall,
  readTestPhone,
  takeNumberCall,
  typedCode,
  type CodeResult,
} from "@/lib/studio/test-phone";
import { maskedPhone, transferNumber } from "@/lib/studio/transfer-rules";
import { refusalFor, takeStudioUse } from "@/lib/studio/usage";

type AdminClient = SupabaseClient<Database>;

/** Transfer numbers one business can keep. */
export const MAX_NUMBERS = 10;

export type TransferNumberItem = { phone: string; verified: boolean; codeSent: boolean };

/**
 * Whether the platform has switched call transfer on. It stays off until a real call shows a
 * transfer connects over our phone line, and what it reports and costs.
 */
export function transfersLive(): boolean {
  return process.env.STUDIO_TRANSFERS === "1";
}

export function hashTransferCode(businessId: string, phone: string, code: string): string {
  return createHash("sha256").update(`${businessId}:${phone}:${code}`).digest("hex");
}

const NOT_SET_UP: CodeResult = { ok: false, error: "Transfer numbers aren't set up on the platform yet.", status: 503 };

// Before phase 40 is pushed the table isn't there.
function missingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/** The business's transfer numbers, checked or not: none before phase 40, null when they can't be read. */
export async function listTransferNumbers(supabase: AdminClient, businessId: string, now = new Date()): Promise<TransferNumberItem[] | null> {
  const { data, error } = await supabase
    .from("studio_transfer_numbers")
    .select("phone, verified_at, code_hash, code_expires_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: true });
  if (error) {
    if (missingTable(error)) return [];
    console.error(`[Studio] couldn't read transfer numbers for ${businessId}: ${error.message}`);
    return null;
  }
  return (data ?? []).map((row) => ({
    phone: row.phone,
    verified: !!row.verified_at,
    codeSent: !!row.code_hash && !!row.code_expires_at && Date.parse(row.code_expires_at) > now.getTime(),
  }));
}

/**
 * The business's checked numbers, the only ones a transfer may ring; null when they couldn't be
 * read. Pages and tests treat that as none, but a publish refuses rather than drop live transfers.
 */
export async function listVerifiedNumbers(supabase: AdminClient, businessId: string): Promise<string[] | null> {
  const list = await listTransferNumbers(supabase, businessId);
  return list && list.filter((n) => n.verified).map((n) => n.phone);
}

/** Refuses the platform's own lines, failing closed when they can't be read. */
async function refusePlatformLine(phone: string): Promise<CodeResult | null> {
  try {
    if ((await platformNumbers()).has(phone)) return { ok: false, error: "That's one of the platform's own lines, so calls can't be transferred to it.", status: 400 };
  } catch (err) {
    console.error(`[Studio] couldn't read the platform's numbers: ${(err as Error).message}`);
    return { ok: false, error: "Couldn't check that number just now. Try again in a moment.", status: 503 };
  }
  return null;
}

const PLATFORM_CACHE_MS = 10 * 60 * 1000;
let platformCache: { numbers: Set<string>; at: number } | null = null;

/**
 * The phone numbers on the platform's own Cartesia account. A transfer to one would ring
 * whichever agent answers it, so none can be a transfer number. Throws when they can't be read,
 * so a number is never let through unchecked.
 */
export async function platformNumbers(now = Date.now()): Promise<Set<string>> {
  if (platformCache && now - platformCache.at < PLATFORM_CACHE_MS) return platformCache.numbers;
  const numbers = new Set<string>();
  let after: string | null = null;
  for (let page = 0; page < 10; page++) {
    const query: string = after ? `?starting_after=${encodeURIComponent(after)}` : "";
    const res = await fetch(`${CARTESIA_API}/agents/phone-numbers${query}`, { headers: cartesiaHeaders(), cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Cartesia answered ${res.status} when listing phone numbers`);
    const body = (await res.json().catch(() => null)) as { data?: { id?: unknown; number?: unknown }[]; has_more?: boolean } | null;
    const items = body?.data ?? [];
    for (const item of items) if (typeof item.number === "string") numbers.add(item.number);
    const last = items.at(-1)?.id;
    if (!body?.has_more || typeof last !== "string") break;
    after = last;
  }
  platformCache = { numbers, at: now };
  return numbers;
}

/** For tests: forget the platform's numbers read earlier. */
export function forgetPlatformNumbers() {
  platformCache = null;
}

/** Rings `input` and reads out a code for it. It becomes a transfer number once the code comes back. */
export async function sendTransferCode(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  input: string,
  now = new Date()
): Promise<CodeResult> {
  const phone = transferNumber(input);
  if (!phone) return { ok: false, error: "Enter an Indian phone number with its area code, like 98765 43210 or 040 2345 6789.", status: 400 };

  const { data: existing, error: readError } = await supabase
    .from("studio_transfer_numbers")
    .select("id, verified_at")
    .eq("business_id", owner.businessId)
    .eq("phone", phone)
    .maybeSingle();
  if (readError) return missingTable(readError) ? NOT_SET_UP : { ok: false, error: "Couldn't send a code just now. Try again in a moment.", status: 503 };
  if (existing?.verified_at) return { ok: false, error: "That number is already checked.", status: 409 };
  if (!existing) {
    const { count } = await supabase.from("studio_transfer_numbers").select("id", { count: "exact", head: true }).eq("business_id", owner.businessId);
    if ((count ?? 0) >= MAX_NUMBERS) return { ok: false, error: `You can keep up to ${MAX_NUMBERS} transfer numbers. Remove one first.`, status: 400 };
  }

  const platformLine = await refusePlatformLine(phone);
  if (platformLine) return platformLine;

  // The business's allowance first: a request it refuses must not use up one of the number's calls.
  const use = await takeStudioUse(supabase, owner.businessId, "transfer_code");
  if (use !== "ok") return { ok: false, ...refusalFor("transfer_code", use) };
  const perNumber = await takeNumberCall(supabase, phone, now);
  if (!perNumber.ok) return perNumber;

  const code = newCode();
  const pending = {
    code_hash: hashTransferCode(owner.businessId, phone, code),
    code_expires_at: new Date(now.getTime() + CODE_MINUTES * 60 * 1000).toISOString(),
    code_tries: 0,
    updated_at: now.toISOString(),
  };
  // A new code never unchecks a number: verified_at is set only when a code comes back.
  const { error: saveError } = existing
    ? await supabase.from("studio_transfer_numbers").update(pending).eq("id", existing.id)
    : await supabase.from("studio_transfer_numbers").insert({ business_id: owner.businessId, phone, created_by: owner.userId, ...pending });
  if (saveError) return { ok: false, error: "Couldn't send a code just now. Try again in a moment.", status: 503 };

  // A fixed message: the platform's line never says words an owner typed, such as their business name.
  return placeCodeCall(supabase, owner, phone, codeMessage(code, "checks this number for call transfers from an AI phone agent"));
}

/** Checks the code typed back for a transfer number. The database counts every try (phase 40). */
export async function verifyTransferCode(supabase: AdminClient, businessId: string, input: string, typed: string): Promise<CodeResult> {
  const phone = transferNumber(input);
  if (!phone) return { ok: false, error: "That isn't one of your transfer numbers.", status: 400 };
  const code = typedCode(typed);
  if (!code) return { ok: false, error: "Enter the 6-digit code from the call.", status: 400 };
  const { data, error } = await supabase.rpc("check_transfer_code", { p_business_id: businessId, p_phone: phone, p_hash: hashTransferCode(businessId, phone, code) });
  if (error) {
    console.error(`[Studio] couldn't check a transfer code for ${maskedPhone(phone)}: ${error.message}`);
    return NOT_SET_UP;
  }
  return codeCheckResult(data?.[0]);
}

/**
 * Adds the caller's own checked test phone as a transfer number: it already answered a code call.
 * `expected` is the phone the page offered; when the test phone has changed since, nothing is added.
 */
export async function addTestPhone(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  expected: string | null = null,
  now = new Date()
): Promise<CodeResult> {
  const test = await readTestPhone(supabase, owner.userId);
  if (!test?.verified) return { ok: false, error: "Check your test phone first, on a test call.", status: 400 };
  if (expected !== null && transferNumber(expected) !== test.phone) {
    return { ok: false, error: "Your test phone changed since this page opened. Reload the page to use the new one.", status: 409 };
  }
  const platformLine = await refusePlatformLine(test.phone);
  if (platformLine) return platformLine;
  const { data: existing, error: readError } = await supabase
    .from("studio_transfer_numbers")
    .select("id, verified_at")
    .eq("business_id", owner.businessId)
    .eq("phone", test.phone)
    .maybeSingle();
  if (readError) return missingTable(readError) ? NOT_SET_UP : { ok: false, error: "Couldn't add it just now. Try again.", status: 503 };
  if (existing?.verified_at) return { ok: true };
  const checked = { verified_at: now.toISOString(), code_hash: null, code_expires_at: null, code_tries: 0, updated_at: now.toISOString() };
  const { error } = existing
    ? await supabase.from("studio_transfer_numbers").update(checked).eq("id", existing.id)
    : await supabase.from("studio_transfer_numbers").insert({ business_id: owner.businessId, phone: test.phone, created_by: owner.userId, ...checked });
  return error ? { ok: false, error: "Couldn't add it just now. Try again.", status: 503 } : { ok: true };
}

/** The numbers a live agent transfers to on calls today, as its provider has it. */
function liveTransferNumbers(config: Record<string, unknown>): string[] {
  const transfers = (config as LiveAgentConfig).system_tools?.transfer_to_number?.transfers ?? [];
  return transfers.map((t) => (typeof t?.destination?.phone_number === "string" ? transferNumber(t.destination.phone_number) : null)).filter((n): n is string => n !== null);
}

/**
 * Removes a transfer number. A number any agent's transfers name stays until it's out of them:
 * published rules ring it on live calls, and a draft's would on its next publish. An agent
 * brought in from before the Studio and not yet published still runs its old setup, so that is
 * read from the provider. So removing one never leaves an agent ringing an unchecked number.
 */
export async function removeTransferNumber(
  supabase: AdminClient,
  businessId: string,
  input: string,
  provider: Pick<StudioProvider, "getAgent"> = cartesiaStudioProvider(supabase)
): Promise<CodeResult> {
  const phone = transferNumber(input);
  if (!phone) return { ok: false, error: "That isn't one of your transfer numbers.", status: 400 };
  const { data: agents, error: agentsError } = await supabase
    .from("agent_configs")
    .select("ai_employee_id, draft, published, provider_agent_id")
    .eq("business_id", businessId)
    .eq("owned_by_platform", true);
  if (agentsError) return { ok: false, error: "Couldn't remove it just now. Try again.", status: 503 };
  const names = (config: unknown) => {
    const { transfer } = sanitizeAgentConfig(config).actions;
    return transfer.enabled && transfer.rules.some((rule) => transferNumber(rule.number) === phone);
  };
  const using = [];
  for (const row of agents ?? []) {
    if (names(row.draft) || (row.published !== null && names(row.published))) using.push(row);
    else if (row.published === null && row.provider_agent_id) {
      try {
        if (liveTransferNumbers((await provider.getAgent(row.provider_agent_id)).config).includes(phone)) using.push(row);
      } catch (err) {
        // An agent the provider no longer has rings nobody.
        if (err instanceof CartesiaStudioError && err.status === 404) continue;
        console.error(`[Studio] couldn't read agent ${row.provider_agent_id}'s live transfers: ${(err as Error).message}`);
        return { ok: false, error: "Couldn't check which numbers your agents ring on calls just now. Try again in a moment.", status: 503 };
      }
    }
  }
  if (using.length) {
    const { data: found } = await supabase.from("ai_employees").select("name").in("id", using.map((row) => row.ai_employee_id));
    const who = (found ?? []).map((n) => n.name).join(", ") || "An agent";
    return { ok: false, error: `${who} transfers calls to this number. Take it out of the agent's transfers, and publish if it's live, first.`, status: 409 };
  }
  const { error } = await supabase.from("studio_transfer_numbers").delete().eq("business_id", businessId).eq("phone", phone);
  if (error) return missingTable(error) ? NOT_SET_UP : { ok: false, error: "Couldn't remove it just now. Try again.", status: 503 };
  return { ok: true };
}

/**
 * Numbers an agent brought into the Studio already transferred to: the platform set them up, so
 * they count as checked and its first publish keeps them. Platform numbers are left out. False
 * when they couldn't all be saved, so the agent isn't brought in without them. Before phase 40
 * there's nowhere to keep them, and transfers can't be on, so that's no failure.
 */
export async function keepAdoptedNumbers(supabase: AdminClient, businessId: string, numbers: string[], now = new Date()): Promise<boolean> {
  let own: Set<string>;
  try {
    own = await platformNumbers();
  } catch (err) {
    console.error(`[Studio] couldn't read the platform's numbers to keep ${businessId}'s transfer numbers: ${(err as Error).message}`);
    return false;
  }
  for (const phone of new Set(numbers)) {
    if (own.has(phone)) continue;
    const { error } = await supabase
      .from("studio_transfer_numbers")
      .upsert({ business_id: businessId, phone, verified_at: now.toISOString(), updated_at: now.toISOString() }, { onConflict: "business_id,phone" });
    if (error && missingTable(error)) return true;
    if (error) {
      console.error(`[Studio] couldn't keep transfer number ${maskedPhone(phone)} for ${businessId}: ${error.message}`);
      return false;
    }
  }
  return true;
}
