/**
 * "Buy a number" (docs/11, step 2): a business verified on Vobiz's KYC page (kyc.ts) picks a number
 * from Vobiz's live list, and we buy it into the business's Vobiz sub-account (vobiz.ts); Vobiz
 * charges our main account. It costs the owner NUMBER_RENT_PAISE a month from their credits: the
 * first month as they buy, then every month in the minute tick (settleNumberRent). It calls out
 * through the sub-account's own SIP login, on a LiveKit trunk of its own (trunks.ts), and goes live
 * at once, with no test call. Its incoming calls come through the sub-account's inbound trunk to
 * our engine, as a connected number's do. Unpaid rent pauses it after RENT_GRACE_DAYS. "Stop
 * renting" ends it when the paid month runs out: it goes back to our main account's pool, off the
 * business's KYC, for us to keep or release.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { formatRupees, getBalancePaise } from "@/lib/billing/credits";
import type { Database, PhoneNumber } from "@/lib/database.types";
import { formatPhone } from "@/lib/format";
import { CONTACT, SITE_NAME } from "@/landing/content";
import { LINE_HOLD_MINUTES } from "@/lib/numbers/lines";
import { numberView, type NumberView } from "@/lib/numbers/numbers";
import { accountAuth, ensureSip, readAccount, refreshKyc } from "@/lib/numbers/kyc";
import { deleteNumberIncoming, deleteNumberTrunk, saveNumberIncoming, saveNumberTrunk } from "@/lib/numbers/trunks";
import { canBuyNumbers, findForSale, numbersForSale, purchaseNumber, routeIncoming, takeBackNumber, unrouteIncoming, vobizBalancePaise } from "@/lib/numbers/vobiz";
import { toE164 } from "@/lib/phone";
import { isMissingTable } from "@/lib/supabase/rpc";
import { canEncryptTokens, encryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

// The user's price, 30 Oct: ₹649 a month with 1 channel, like Outpero. Vobiz charges us ₹500
// (080) or ₹600 (079) a month and ₹100 once, so a number costing us this much or more isn't sold.
export const NUMBER_RENT_PAISE = 64_900;
export const RENT_GRACE_DAYS = 3;

// Mirrored by the Buy list's area picker (components/numbers/PhoneNumbers.tsx).
export const AREAS = [
  { id: "80", name: "Karnataka (080)", prefix: "+9180" },
  { id: "79", name: "Gujarat (079)", prefix: "+9179" },
] as const;

type Problem = { ok: false; error: string; status: number };
const problem = (error: string, status = 400): Problem => ({ ok: false, error, status });

export type SaleList = { ok: true; numbers: { number: string; region: string }[]; page: number; more: boolean };

/**
 * A page of the numbers an owner can buy: in an area, or with some digits anywhere in them (a
 * leading 0 reads as India's, so "080" finds Bengaluru's numbers).
 */
export async function listForSale(area: string, digits: string, page: number): Promise<SaleList | Problem> {
  if (!canBuyNumbers()) return problem("Buying numbers isn't switched on yet.", 503);
  const prefix = AREAS.find((a) => a.id === area)?.prefix ?? null;
  let wanted = digits.replace(/\D/g, "").slice(0, 12);
  if (wanted.startsWith("0")) wanted = `91${wanted.slice(1)}`;
  const found = await numbersForSale(wanted || prefix || "", Math.max(1, Math.min(page, 200)));
  if (!found.ok) {
    console.error(`[Numbers] couldn't read Vobiz's numbers for sale: ${found.message}`);
    return problem("Couldn't load the numbers for sale. Try again in a minute.", 502);
  }
  const numbers = found.page.numbers
    .filter((n) => (!prefix || n.number.startsWith(prefix)) && n.monthlyPaise < NUMBER_RENT_PAISE)
    .map((n) => ({ number: n.number, region: n.region }));
  return { ok: true, numbers, page: found.page.page, more: found.page.more };
}

/** The same day next month, or the month's last day when it has no such day (31 Jan → 28 Feb). */
export function oneMonthAfter(iso: string): string {
  const from = new Date(iso);
  const next = new Date(from);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return next.toISOString();
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** A month's rent from `from`, once: the ref makes a retry or a second tick a no-op. False when it wasn't taken. */
async function chargeRent(supabase: AdminClient, row: PhoneNumber, from: string): Promise<boolean> {
  const { error } = await supabase.from("credit_ledger").insert({
    business_id: row.business_id,
    kind: "number_rent",
    amount_paise: -row.monthly_rent_paise,
    ref: `number_rent:${row.id}:${from.slice(0, 10)}`,
    note: `${formatPhone(row.number)}, ${shortDate(from)} – ${shortDate(oneMonthAfter(from))}`,
  });
  if (error && error.code !== "23505") {
    console.error(`[Numbers] couldn't charge rent for ${row.id}: ${error.message}`);
    return false;
  }
  return true;
}

/** Gives back a first month taken for a number we then couldn't buy. */
async function refundRent(supabase: AdminClient, row: PhoneNumber): Promise<void> {
  const { error } = await supabase.from("credit_ledger").insert({
    business_id: row.business_id,
    kind: "number_rent",
    amount_paise: row.monthly_rent_paise,
    ref: `number_refund:${row.id}`,
    note: `${formatPhone(row.number)} wasn't bought, so this is back`,
  });
  if (error && error.code !== "23505") console.error(`[Numbers] REFUND FAILED for ${row.business_id}, ${row.number}: ${error.message}`);
}

/** Buys `body.number` for the owner's business, once it's verified, and sets it up to call. */
export async function buyNumber(
  supabase: AdminClient,
  owner: { businessId: string; userId: string },
  body: Record<string, unknown>
): Promise<{ ok: true; number: NumberView } | Problem> {
  if (!canBuyNumbers() || !canEncryptTokens()) return problem("Buying numbers isn't switched on yet.", 503);
  const number = toE164(typeof body.number === "string" ? body.number : "");
  if (!number?.startsWith("+91")) return problem("Pick a number from the list.");

  let account = await readAccount(supabase, owner.businessId);
  if (account && account.kyc_status !== "verified") account = await refreshKyc(supabase, account, true);
  if (account?.kyc_status !== "verified") return problem("Verify your business first: a number is registered in your name, so Vobiz needs your KYC.", 403);

  const { data: mine } = await supabase.from("phone_numbers").select("id").eq("business_id", owner.businessId).eq("number", number).maybeSingle();
  if (mine) return problem("You already have this number.", 409);

  const sale = await findForSale(number);
  if (sale === "unknown") return problem("Couldn't reach the phone company. Try again in a minute.", 502);
  if (!sale) return problem("Someone just bought that number. Pick another.", 409);
  if (sale.monthlyPaise >= NUMBER_RENT_PAISE) return problem("That number can't be bought here. Pick another.");

  const balance = await getBalancePaise(supabase, owner.businessId);
  if (balance < NUMBER_RENT_PAISE) {
    return problem(`A number costs ${formatRupees(NUMBER_RENT_PAISE)} a month from your credits, and you have ${formatRupees(balance)}. Add credits first.`, 402);
  }
  // Our Vobiz account pays the setup fee and first month; without enough there, nothing is taken.
  const ours = await vobizBalancePaise();
  const cost = sale.setupPaise + sale.monthlyPaise;
  if (ours !== null && ours < cost) {
    await tellUs("Top up Vobiz: a number sale was stopped", [
      `An owner tried to buy ${formatPhone(number)}, which costs ${formatRupees(cost)} on Vobiz.`,
      `Our Vobiz balance is ${formatRupees(ours)}. Nothing was bought or charged.`,
    ]);
    return problem("Numbers can't be bought for a few hours. Nothing was charged. Try again later.", 503);
  }
  // The business's SIP login and trunks, made at its first purchase: before anything is charged.
  const set = await ensureSip(supabase, account);
  if (!set.ok) {
    console.error(`[Numbers] couldn't set up calling for ${account.vobiz_account}: ${set.message}`);
    await tellUs("A number sale was stopped: Vobiz set-up failed", [`Business ${owner.businessId} (${account.vobiz_account}).`, `Vobiz answered: ${set.message}`, "Nothing was bought or charged."]);
    return problem("Couldn't set up calling for your account. Nothing was charged. Try again in a minute.", 502);
  }
  const sip = set.sip;

  const now = new Date().toISOString();
  const { data: row, error } = await supabase
    .from("phone_numbers")
    .insert({
      business_id: owner.businessId,
      number,
      source: "bought",
      provider: "vobiz",
      sip_address: sip.domain,
      sip_username: sip.username,
      sip_password: encryptSecret(sip.password),
      sip_transport: "tcp",
      channels: 1,
      monthly_rent_paise: NUMBER_RENT_PAISE,
      next_rent_at: oneMonthAfter(now),
      created_by: owner.userId,
    })
    .select("*")
    .single();
  if (error?.code === "23505") return problem("You already have this number.", 409);
  if (isMissingTable(error)) return problem("Phone numbers aren't switched on yet.", 503);
  if (error || !row) return problem("Couldn't buy the number. Try again.", 500);

  // Taken first and checked after, so two purchases at once can't both spend the same credits.
  const undo = async () => {
    await refundRent(supabase, row);
    await supabase.from("phone_numbers").delete().eq("id", row.id);
  };
  if (!(await chargeRent(supabase, row, now))) {
    await supabase.from("phone_numbers").delete().eq("id", row.id);
    return problem("Couldn't take the rent from your credits. Try again.", 500);
  }
  if ((await getBalancePaise(supabase, owner.businessId)) < 0) {
    await undo();
    return problem("Your credits ran short. Nothing was bought. Add credits and try again.", 402);
  }

  const bought = await purchaseNumber(number, accountAuth(account));
  if (!bought.ok) {
    await undo();
    console.error(`[Numbers] Vobiz didn't sell ${number}: ${bought.message}`);
    if (bought.gone) return problem("Someone just bought that number. Pick another. Nothing was charged.", 409);
    await tellUs("A number sale failed on Vobiz", [`${formatPhone(number)} for business ${owner.businessId}.`, `Vobiz answered: ${bought.message}`, "The owner's credits were given back."]);
    return problem("The phone company couldn't sell that number just now. Nothing was charged. Try again in a few minutes.", 502);
  }

  const ready = await finishBoughtNumber(supabase, row);
  await tellUs(`Number sold: ${formatPhone(number)}`, [
    `Business ${owner.businessId} bought ${formatPhone(number)} (${sale.region}) for ${formatRupees(NUMBER_RENT_PAISE)} a month.`,
    `Vobiz charged us ${formatRupees(cost)}; its balance was ${ours === null ? "unknown" : formatRupees(ours)} before.`,
    ready.status === "active" ? "It's live." : "It isn't live yet: setting it up on LiveKit failed. The owner's Test my number tries again.",
  ]);
  return { ok: true, number: ready };
}

/**
 * Puts a bought number on our engine: its own LiveKit outbound trunk with the business's Vobiz SIP
 * login, then live, then its incoming calls (LiveKit's trunk and rule, and Vobiz's inbound trunk
 * sending them to us). Safe to run again when a step failed (Test my number does).
 */
export async function finishBoughtNumber(supabase: AdminClient, row: PhoneNumber): Promise<NumberView> {
  const trunk = await saveNumberTrunk(row);
  if (!trunk.ok) {
    console.error(`[Numbers] bought ${row.number} (${row.id}) has no trunk yet: ${trunk.error}`);
    return numberView(row);
  }
  const now = new Date().toISOString();
  const { data: live, error } = await supabase
    .from("phone_numbers")
    .update({ livekit_trunk_id: trunk.trunkId, status: row.status === "paused" ? "paused" : "active", updated_at: now })
    .eq("id", row.id)
    .select("*")
    .single();
  if (error || !live) {
    console.error(`[Numbers] couldn't make bought ${row.id} live: ${error?.message}`);
    return numberView({ ...row, livekit_trunk_id: trunk.trunkId });
  }
  const incoming = await saveNumberIncoming(live);
  if (!incoming.ok) console.warn(`[Numbers] bought ${row.id} is live without incoming calls: ${incoming.error}`);
  const account = await readAccount(supabase, live.business_id);
  const routed = account?.inbound_trunk_id
    ? await routeIncoming(live.number, account.inbound_trunk_id, accountAuth(account))
    : { ok: false as const, message: "no inbound trunk" };
  if (!routed.ok) {
    console.warn(`[Numbers] Vobiz isn't sending ${live.number}'s calls to us: ${routed.message}`);
    await tellUs(`Incoming calls not set up for ${formatPhone(live.number)}`, [
      `Vobiz didn't route the number to our engine: ${routed.message}.`,
      `Calls out work. In Vobiz's console, sub-account ${account?.vobiz_account ?? "?"}, assign the number to its "Repeat Free incoming" trunk.`,
    ]);
  }
  return numberView(live);
}

export type RentResult = { charged: number; paused: number; ended: number };

/**
 * The minute tick's rent run: each bought number whose month is up is charged for the next one,
 * and comes back from a pause once it's paid. Without the credits it keeps working for
 * RENT_GRACE_DAYS, then pauses (its calls wait, callers are turned away). A number the owner
 * stopped renting leaves their account instead.
 */
export async function settleNumberRent(supabase: AdminClient, now = Date.now()): Promise<RentResult> {
  const done: RentResult = { charged: 0, paused: 0, ended: 0 };
  const { data: due, error } = await supabase
    .from("phone_numbers")
    .select("*")
    .eq("source", "bought")
    .gt("monthly_rent_paise", 0)
    .lte("next_rent_at", new Date(now).toISOString())
    .order("next_rent_at")
    .limit(200);
  if (error || !due?.length) return done;

  for (const row of due) {
    const dueAt = row.next_rent_at!;
    if (row.rent_ends_at && Date.parse(row.rent_ends_at) <= now) {
      if (await endRental(supabase, row)) done.ended += 1;
      continue;
    }
    if ((await getBalancePaise(supabase, row.business_id)) >= row.monthly_rent_paise) {
      if (!(await chargeRent(supabase, row, dueAt))) continue;
      await supabase
        .from("phone_numbers")
        .update({ next_rent_at: oneMonthAfter(dueAt), status: row.status === "paused" ? "active" : row.status, updated_at: new Date(now).toISOString() })
        .eq("id", row.id)
        .eq("next_rent_at", dueAt);
      done.charged += 1;
    } else if (row.status === "active" && now - Date.parse(dueAt) >= RENT_GRACE_DAYS * 86_400_000) {
      await supabase.from("phone_numbers").update({ status: "paused", updated_at: new Date(now).toISOString() }).eq("id", row.id).eq("status", "active");
      await tellUs(`Number paused for rent: ${formatPhone(row.number)}`, [
        `Business ${row.business_id} hasn't had the credits for its rent since ${shortDate(dueAt)}.`,
        "Its calls wait until it's paid. Vobiz still charges us for it: release it there if it stays unpaid.",
      ]);
      done.paused += 1;
    }
  }
  return done;
}

/** Takes a stopped number off the owner's account, unless it's on a call (the next tick tries again). */
async function endRental(supabase: AdminClient, row: PhoneNumber): Promise<boolean> {
  const { count } = await supabase
    .from("phone_number_lines")
    .select("call_id", { count: "exact", head: true })
    .eq("phone_number_id", row.id)
    .is("released_at", null)
    .gt("taken_at", new Date(Date.now() - LINE_HOLD_MINUTES * 60_000).toISOString());
  if (count) return false;
  const { error } = await supabase.from("phone_numbers").delete().eq("id", row.id);
  if (error) {
    console.error(`[Numbers] couldn't end the rental of ${row.id}: ${error.message}`);
    return false;
  }
  if (row.livekit_trunk_id) await deleteNumberTrunk(row.livekit_trunk_id);
  await deleteNumberIncoming(row);
  const account = await readAccount(supabase, row.business_id);
  if (account) await unrouteIncoming(row.number, accountAuth(account));
  const back = await takeBackNumber(row.number);
  await tellUs(`Number given back: ${formatPhone(row.number)}`, [
    `Business ${row.business_id} stopped renting it, and its paid month has ended.`,
    back.ok
      ? "It's back in our main Vobiz account's pool, off their KYC."
      : `It's still in their Vobiz sub-account ${account?.vobiz_account ?? "?"}: Vobiz wouldn't take it back yet (${back.message}). Vobiz allows that 15 days after the number's last call.`,
    "Vobiz charges for it monthly until it's released in Vobiz's console (they charge ₹700), or you keep it.",
  ]);
  return true;
}

/** An email to us about a sale, a failure or a number to look after; best effort. */
async function tellUs(subject: string, lines: string[]): Promise<void> {
  console.log(`[Numbers] ${subject}: ${lines.join(" ")}`);
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESULTS_FROM_EMAIL?.trim() || `${SITE_NAME} <onboarding@resend.dev>`,
      to: [process.env.ENGINE_ALERT_EMAIL?.trim() || CONTACT],
      subject: `[${SITE_NAME} numbers] ${subject}`,
      text: lines.join("\n"),
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch((err: Error) => err);
  if (res instanceof Error || !res.ok) console.error(`[Numbers] email failed: ${res instanceof Error ? res.message : `${res.status}`}`);
}
