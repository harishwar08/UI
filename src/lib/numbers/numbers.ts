/**
 * A business's own phone numbers (docs/11, step 1): the owner connects a number from their phone
 * company with the SIP login it gave them, tests it with a call to their own phone (test.ts), and
 * chooses the agent that calls from it. Each number has its own LiveKit trunk (trunks.ts), and
 * carries as many calls at once as its channels (lines.ts). Once live, calls to it ring that agent
 * too (incoming.ts). The password is kept encrypted and never leaves the server. Numbers can also
 * be bought here (buy.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PhoneNumber } from "@/lib/database.types";
import { LINE_HOLD_MINUTES } from "@/lib/numbers/lines";
import { deleteNumberIncoming, deleteNumberTrunk, saveNumberTrunk } from "@/lib/numbers/trunks";
import { toE164 } from "@/lib/phone";
import { isMissingTable } from "@/lib/supabase/rpc";
import { canEncryptTokens, encryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

export const PROVIDERS = [
  { id: "vobiz", name: "Vobiz" },
  { id: "exotel", name: "Exotel" },
  { id: "plivo", name: "Plivo" },
  { id: "tata", name: "Tata Tele" },
  { id: "other", name: "Another company" },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]["id"];

export const MAX_CHANNELS = 50;
// A test whose call never reported back (no worker took it) shows as failed after this.
const TEST_GIVE_UP_MS = 2 * 60_000;

/** What the browser sees of a number: everything but the password. */
export type NumberView = {
  id: string;
  number: string;
  source: PhoneNumber["source"];
  provider: string;
  sipAddress: string;
  sipUsername: string;
  hasPassword: boolean;
  transport: PhoneNumber["sip_transport"];
  channels: number;
  agentId: string | null;
  // "new" until a test call to the owner's phone was answered.
  status: PhoneNumber["status"];
  test: { status: "calling" | "passed" | "failed"; error: string | null; at: string | null } | null;
  rentPaise: number;
  nextRentAt: string | null;
  // A bought number the owner stopped renting leaves their account then.
  rentEndsAt: string | null;
  // Its rent is due and not yet paid (buy.ts pauses it after a few days).
  rentLate: boolean;
  // Calls on it right now.
  inUse: number;
  // Whether its agent answers people who ring it (phase 62); the owner can turn it off.
  incomingOn: boolean;
};

export function numberView(row: PhoneNumber, inUse = 0): NumberView {
  const stuck = row.test_status === "calling" && row.tested_at && Date.now() - Date.parse(row.tested_at) > TEST_GIVE_UP_MS;
  return {
    id: row.id,
    number: row.number,
    source: row.source,
    provider: row.provider,
    sipAddress: row.sip_address,
    sipUsername: row.sip_username ?? "",
    hasPassword: Boolean(row.sip_password),
    transport: row.sip_transport,
    channels: row.channels,
    agentId: row.ai_employee_id,
    status: row.status,
    test: row.test_status
      ? stuck
        ? { status: "failed", error: "The test call didn't start. Try again in a minute.", at: row.tested_at }
        : { status: row.test_status, error: row.test_error, at: row.tested_at }
      : null,
    rentPaise: row.monthly_rent_paise,
    nextRentAt: row.next_rent_at,
    rentEndsAt: row.rent_ends_at ?? null,
    rentLate: row.source === "bought" && Boolean(row.next_rent_at) && Date.parse(row.next_rent_at!) <= Date.now(),
    inUse,
    incomingOn: row.incoming_on !== false,
  };
}

/** The business's numbers, oldest first, with the calls on each right now. Empty before phase 52. */
export async function listNumbers(supabase: AdminClient, businessId: string): Promise<NumberView[]> {
  const { data: rows, error } = await supabase.from("phone_numbers").select("*").eq("business_id", businessId).order("created_at");
  if (error || !rows?.length) return [];
  const { data: open } = await supabase
    .from("phone_number_lines")
    .select("phone_number_id")
    .eq("business_id", businessId)
    .is("released_at", null)
    .gt("taken_at", new Date(Date.now() - LINE_HOLD_MINUTES * 60_000).toISOString());
  const inUse = new Map<string, number>();
  for (const line of open ?? []) inUse.set(line.phone_number_id, (inUse.get(line.phone_number_id) ?? 0) + 1);
  return rows.map((row) => numberView(row, inUse.get(row.id) ?? 0));
}

export async function readNumber(supabase: AdminClient, businessId: string, id: string): Promise<PhoneNumber | null> {
  const { data } = await supabase.from("phone_numbers").select("*").eq("id", id).eq("business_id", businessId).maybeSingle();
  return data ?? null;
}

type SipDetails = { provider: ProviderId; sipAddress: string; sipUsername: string; sipPassword?: string; transport: PhoneNumber["sip_transport"] };

export type ConnectInput = SipDetails & { number: string; channels: number };

type Problem = { ok: false; error: string; status: number };
const problem = (error: string, status = 400): Problem => ({ ok: false, error, status });

/** The SIP domain or address as LiveKit takes it: host or IP, maybe a port, no "sip:" or path. */
function sipHost(input: string): string | null {
  const host = input.trim().toLowerCase().replace(/^sips?:/, "").replace(/^\/\//, "").replace(/\/.*$/, "");
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/.test(host) && host.length <= 253 ? host : null;
}

function readSip(body: Record<string, unknown>, existing?: PhoneNumber): { ok: true; sip: SipDetails } | Problem {
  const provider = PROVIDERS.some((p) => p.id === body.provider) ? (body.provider as ProviderId) : ((existing?.provider as ProviderId) ?? "other");
  const address = sipHost(typeof body.sipAddress === "string" ? body.sipAddress : (existing?.sip_address ?? ""));
  if (!address) return problem("Enter the SIP domain your phone company gave you, like sip.example.com.");
  const username = (typeof body.sipUsername === "string" ? body.sipUsername : (existing?.sip_username ?? "")).trim();
  if (username.length > 128) return problem("That username is too long.");
  const password = typeof body.sipPassword === "string" && body.sipPassword !== "" ? body.sipPassword : undefined;
  if (password && password.length > 256) return problem("That password is too long.");
  if (username && !password && !existing?.sip_password) return problem("Enter the SIP password for that username.");
  const transport = body.transport === "udp" || body.transport === "auto" || body.transport === "tcp" ? body.transport : (existing?.sip_transport ?? "tcp");
  return { ok: true, sip: { provider, sipAddress: address, sipUsername: username, sipPassword: password, transport } };
}

function readChannels(value: unknown): number | null {
  const channels = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(channels) && channels >= 1 && channels <= MAX_CHANNELS ? channels : null;
}

/** Saves a new number and makes its trunk. It takes calls once its test call is answered. */
export async function connectNumber(
  supabase: AdminClient,
  owner: { businessId: string; userId: string },
  body: Record<string, unknown>
): Promise<{ ok: true; number: NumberView } | Problem> {
  const number = toE164(typeof body.number === "string" ? body.number : "");
  if (!number) return problem("Enter the number with its area code, like 080 1234 5678 or +91 80 1234 5678.");
  const channels = readChannels(body.channels ?? 1);
  if (!channels) return problem(`Channels must be a whole number from 1 to ${MAX_CHANNELS}.`);
  const read = readSip(body);
  if (!read.ok) return read;
  if (read.sip.sipPassword && !canEncryptTokens()) return problem("Numbers can't be connected on this server yet.", 503);

  const { data: row, error } = await supabase
    .from("phone_numbers")
    .insert({
      business_id: owner.businessId,
      number,
      provider: read.sip.provider,
      sip_address: read.sip.sipAddress,
      sip_username: read.sip.sipUsername || null,
      sip_password: read.sip.sipPassword ? encryptSecret(read.sip.sipPassword) : null,
      sip_transport: read.sip.transport,
      channels,
      created_by: owner.userId,
    })
    .select("*")
    .single();
  if (error?.code === "23505") return problem("You've already added this number.", 409);
  if (isMissingTable(error)) return problem("Phone numbers aren't switched on yet.", 503);
  if (error || !row) return problem("Couldn't save the number. Try again.", 500);

  const trunk = await saveNumberTrunk(row);
  if (!trunk.ok) {
    await supabase.from("phone_numbers").delete().eq("id", row.id);
    return problem(trunk.error, 502);
  }
  await supabase.from("phone_numbers").update({ livekit_trunk_id: trunk.trunkId }).eq("id", row.id);
  return { ok: true, number: numberView({ ...row, livekit_trunk_id: trunk.trunkId }) };
}

/**
 * Changes a number: its agent, its channels, or its SIP details. New SIP details make a new trunk
 * and need a new test before the number makes or takes calls again.
 */
export async function updateNumber(
  supabase: AdminClient,
  row: PhoneNumber,
  body: Record<string, unknown>
): Promise<{ ok: true; number: NumberView } | Problem> {
  const update: Partial<PhoneNumber> = { updated_at: new Date().toISOString() };

  if ("agentId" in body) {
    if (body.agentId === null || body.agentId === "") {
      update.ai_employee_id = null;
    } else {
      const { data: agent } = await supabase
        .from("ai_employees")
        .select("id")
        .eq("id", String(body.agentId))
        .eq("business_id", row.business_id)
        .maybeSingle();
      if (!agent) return problem("That agent isn't one of yours.", 404);
      update.ai_employee_id = agent.id;
    }
  }

  // Incoming calls on or off (phase 62). Off, callers aren't answered; the number still makes calls.
  if ("incomingOn" in body) {
    if (typeof body.incomingOn !== "boolean") return problem("incomingOn must be true or false.");
    update.incoming_on = body.incomingOn;
  }

  // "Stop renting" a bought number, or keep renting it: it leaves the account when its paid month ends (buy.ts).
  if ("stopRenting" in body) {
    if (row.source !== "bought") return problem("Only a number bought here has rent to stop.");
    update.rent_ends_at = body.stopRenting === true ? (row.next_rent_at ?? update.updated_at!) : null;
  }

  if ("channels" in body) {
    if (row.source === "bought") return problem("A number bought here has 1 channel.");
    const channels = readChannels(body.channels);
    if (!channels) return problem(`Channels must be a whole number from 1 to ${MAX_CHANNELS}.`);
    update.channels = channels;
  }

  const sipKeys = ["provider", "sipAddress", "sipUsername", "sipPassword", "transport"];
  if (sipKeys.some((key) => key in body)) {
    if (row.source === "bought") return problem("This number was bought here, so its connection is set up for you.");
    const read = readSip(body, row);
    if (!read.ok) return read;
    if (read.sip.sipPassword && !canEncryptTokens()) return problem("Numbers can't be connected on this server yet.", 503);
    const changed =
      read.sip.sipAddress !== row.sip_address ||
      (read.sip.sipUsername || null) !== row.sip_username ||
      read.sip.transport !== row.sip_transport ||
      Boolean(read.sip.sipPassword);
    update.provider = read.sip.provider;
    if (changed) {
      const next = {
        ...row,
        sip_address: read.sip.sipAddress,
        sip_username: read.sip.sipUsername || null,
        // Clearing the username drops the password with it.
        sip_password: !read.sip.sipUsername ? null : read.sip.sipPassword ? encryptSecret(read.sip.sipPassword) : row.sip_password,
        sip_transport: read.sip.transport,
      };
      const trunk = await saveNumberTrunk(next);
      if (!trunk.ok) return problem(trunk.error, 502);
      Object.assign(update, {
        sip_address: next.sip_address,
        sip_username: next.sip_username,
        sip_password: next.sip_password,
        sip_transport: next.sip_transport,
        livekit_trunk_id: trunk.trunkId,
        // New details haven't been tried: test again first.
        status: row.status === "paused" ? "paused" : "new",
        test_status: null,
        test_error: null,
        test_call_id: null,
      } satisfies Partial<PhoneNumber>);
    }
  }

  const { data: saved, error } = await supabase.from("phone_numbers").update(update).eq("id", row.id).select("*").single();
  if (error || !saved) return problem("Couldn't save that. Try again.", 500);
  // Incoming calls come back with the test that makes it live again (test.ts).
  if (row.status !== "new" && saved.status === "new") await deleteNumberIncoming(row);
  return { ok: true, number: numberView(saved) };
}

/** Removes a number, its trunk and its incoming calls. Refused while it's on a call, so no call is cut off. */
export async function removeNumber(supabase: AdminClient, row: PhoneNumber): Promise<{ ok: true } | Problem> {
  const { count } = await supabase
    .from("phone_number_lines")
    .select("call_id", { count: "exact", head: true })
    .eq("phone_number_id", row.id)
    .is("released_at", null)
    .gt("taken_at", new Date(Date.now() - LINE_HOLD_MINUTES * 60_000).toISOString());
  if (count) return problem("This number is on a call right now. Remove it once the call ends.", 409);
  if (row.source === "bought") return problem("A number bought here is given back with Stop renting, when its paid month ends.");
  const { error } = await supabase.from("phone_numbers").delete().eq("id", row.id);
  if (error) return problem("Couldn't remove the number. Try again.", 500);
  if (row.livekit_trunk_id) await deleteNumberTrunk(row.livekit_trunk_id);
  await deleteNumberIncoming(row);
  return { ok: true };
}
