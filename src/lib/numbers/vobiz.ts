/**
 * Our Vobiz account's API (https://www.vobiz.ai/openapi.json), for numbers bought through us
 * (buy.ts, kyc.ts). Each business that buys gets a sub-account of ours: Vobiz checks the business's
 * KYC on its own page, and the sub-account then holds the business's numbers, a SIP login and two
 * trunks: one our engine dials out through, and one that hands the numbers' incoming calls to our
 * engine (LIVEKIT_SIP_URI). Purchases are charged to our main account (VOBIZ_AUTH_ID).
 *
 * Checked against the live API on 30 Oct: sub-accounts, KYC sessions, credentials and trunks as
 * below. The spec's test KYC endpoints answer 404, and origination URIs keep `uri`, not `sip_uri`.
 */

import { randomBytes } from "crypto";

const BASE = "https://api.vobiz.ai/api/v1";

export type VobizAuth = { id: string; token: string };

export function mainAccount(): VobizAuth | null {
  const id = process.env.VOBIZ_AUTH_ID?.trim();
  const token = process.env.VOBIZ_AUTH_TOKEN?.trim();
  return id && token ? { id, token } : null;
}

/** Numbers can be sold once our Vobiz keys are set and our engine has an address for calls in. */
export function canBuyNumbers(): boolean {
  return Boolean(mainAccount() && process.env.LIVEKIT_SIP_URI?.trim());
}

type Answer<T> = { ok: true; status: number; data: T } | { ok: false; status: number; message: string };

async function call<T>(method: string, path: string, body?: unknown, auth = mainAccount()): Promise<Answer<T>> {
  if (!auth) return { ok: false, status: 503, message: "VOBIZ_AUTH_ID / VOBIZ_AUTH_TOKEN not set" };
  try {
    const res = await fetch(`${BASE}/${path}`, {
      method,
      headers: { "X-Auth-ID": auth.id, "X-Auth-Token": auth.token, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (res.ok) return { ok: true, status: res.status, data: data as T };
    const err = (data && typeof data === "object" ? data : {}) as { message?: string; error?: string; detail?: string };
    return { ok: false, status: res.status, message: String(err.message || err.error || err.detail || text || res.statusText).slice(0, 300) };
  } catch (err) {
    return { ok: false, status: 0, message: (err as Error).message };
  }
}

const failed = (answer: { status: number; message: string }) => `${answer.status} ${answer.message}`;

// ---------- Numbers for sale ----------

/** A number on Vobiz's list, as its API gives it. Fees are in whole rupees. */
type InventoryNumber = {
  e164: string;
  region?: string;
  status?: string;
  setup_fee?: number;
  monthly_fee?: number;
  voice_enabled?: boolean;
  is_blocked?: boolean;
  is_spam?: boolean;
  aadhaar_verification_required?: boolean;
};

export type ForSale = { number: string; region: string; setupPaise: number; monthlyPaise: number };

export type ForSalePage = { numbers: ForSale[]; page: number; more: boolean; total: number };

/**
 * One page of the Indian numbers for sale, `search` matching digits anywhere in the number.
 * Leaves out numbers that can't take calls, are marked as spam, or need the buyer's Aadhaar.
 */
export async function numbersForSale(search: string, page: number): Promise<{ ok: true; page: ForSalePage } | { ok: false; message: string }> {
  const query = new URLSearchParams({ country: "IN", per_page: "100", page: String(page) });
  if (search) query.set("search", search);
  const answer = await call<{ items?: InventoryNumber[]; total?: number }>("GET", `Account/${mainAccount()?.id}/inventory/numbers?${query}`);
  if (!answer.ok) return { ok: false, message: failed(answer) };
  const items = answer.data?.items ?? [];
  const total = answer.data?.total ?? items.length;
  const numbers = items
    .filter((n) => (n.status ?? "active") === "active" && n.voice_enabled !== false && !n.is_blocked && !n.is_spam && !n.aadhaar_verification_required)
    .map((n) => ({ number: n.e164, region: n.region ?? "", setupPaise: Math.round((n.setup_fee ?? 0) * 100), monthlyPaise: Math.round((n.monthly_fee ?? 0) * 100) }));
  return { ok: true, page: { numbers, page, more: page * 100 < total, total } };
}

/** The number on the list right now, or null when it's gone (someone bought it). */
export async function findForSale(e164: string): Promise<ForSale | null | "unknown"> {
  const found = await numbersForSale(e164.replace(/^\+/, ""), 1);
  if (!found.ok) return "unknown";
  return found.page.numbers.find((n) => n.number === e164) ?? null;
}

/** What our Vobiz account can spend, in paise; null when it can't be read. */
export async function vobizBalancePaise(): Promise<number | null> {
  const answer = await call<{ available_balance?: number; balance?: number }>("GET", `Account/${mainAccount()?.id}/balance/INR`);
  if (!answer.ok) return null;
  const rupees = answer.data?.available_balance ?? answer.data?.balance;
  return typeof rupees === "number" ? Math.round(rupees * 100) : null;
}

export type Purchase = { ok: true } | { ok: false; gone: boolean; message: string };

/** Buys the number into the business's sub-account. Vobiz charges our main account for it. */
export async function purchaseNumber(e164: string, account: VobizAuth): Promise<Purchase> {
  const answer = await call("POST", `Account/${account.id}/numbers/purchase-from-inventory`, { e164, currency: "INR" }, account);
  if (answer.ok) return { ok: true };
  return { ok: false, gone: answer.status === 404, message: failed(answer) };
}

// ---------- Sub-accounts and KYC ----------

// Vobiz's business types. Its KYC page asks individuals for PAN + Aadhaar, the rest for PAN + GSTIN.
export const BUSINESS_TYPES = [
  { id: "individual", name: "Individual" },
  { id: "proprietorship", name: "Sole proprietorship" },
  { id: "partnership", name: "Partnership firm" },
  { id: "llp", name: "LLP" },
  { id: "private_limited", name: "Private limited company" },
  { id: "public_limited", name: "Public limited company" },
  { id: "trust", name: "Trust" },
  { id: "society", name: "Society" },
  { id: "huf", name: "HUF" },
  { id: "government", name: "Government body" },
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number]["id"];

/** A sub-account that must pass its own KYC before it can call, named after the business. */
export async function createSubAccount(input: { name: string; email: string; businessType: BusinessType }): Promise<{ ok: true; auth: VobizAuth } | { ok: false; message: string }> {
  const answer = await call<{ sub_account?: { auth_id?: string; auth_token?: string }; auth_credentials?: { auth_id?: string; auth_token?: string } }>(
    "POST",
    `accounts/${mainAccount()?.id}/sub-accounts/`,
    { name: input.name.slice(0, 100), email: input.email, kyc_mode: "customer_use", business_type: input.businessType }
  );
  if (!answer.ok) return { ok: false, message: failed(answer) };
  const id = answer.data?.auth_credentials?.auth_id ?? answer.data?.sub_account?.auth_id;
  const token = answer.data?.auth_credentials?.auth_token ?? answer.data?.sub_account?.auth_token;
  return id && token ? { ok: true, auth: { id, token } } : { ok: false, message: "no auth_id in Vobiz's answer" };
}

export async function updateSubAccount(subAccount: string, fields: { businessType?: BusinessType; email?: string }): Promise<boolean> {
  const answer = await call("PUT", `accounts/${mainAccount()?.id}/sub-accounts/${subAccount}`, {
    ...(fields.businessType ? { business_type: fields.businessType } : {}),
    ...(fields.email ? { email: fields.email } : {}),
  });
  if (!answer.ok) console.warn(`[Numbers] couldn't update Vobiz sub-account ${subAccount}: ${failed(answer)}`);
  return answer.ok;
}

/** A link to Vobiz's KYC page; the owner comes back to `returnTo`, and Vobiz posts the result to `webhook`. */
export async function kycLink(subAccount: string, returnTo: string, webhook: string | null): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const answer = await call<{ widget_url?: string | null }>("POST", `sub-accounts/${subAccount}/kyc-sessions`, {
    account_auth_id: subAccount,
    flow_type: "redirect",
    redirect_url: returnTo,
    ...(webhook ? { webhook_url: webhook } : {}),
    expires_in_days: 7,
  });
  if (!answer.ok) return { ok: false, message: failed(answer) };
  return answer.data?.widget_url ? { ok: true, url: answer.data.widget_url } : { ok: false, message: "no widget_url in Vobiz's answer" };
}

export type KycState = { status: "pending" | "verified" | "failed"; name: string | null };

/**
 * Where the sub-account's KYC stands, as Vobiz has it: verified once Vobiz lets it call. A fresh
 * one answers kyc_status "pending" with calls blocked (checked 30 Oct). The other values are read
 * loosely, since the test endpoints that would show them aren't live.
 */
export async function kycState(subAccount: string): Promise<KycState | null> {
  const answer = await call<{ kyc_status?: string | null; kyc_calls_blocked?: boolean; kyc_verified_name?: string | null }>(
    "GET",
    `accounts/${mainAccount()?.id}/sub-accounts/${subAccount}`
  );
  if (!answer.ok) {
    console.warn(`[Numbers] couldn't read KYC for ${subAccount}: ${failed(answer)}`);
    return null;
  }
  const status = String(answer.data?.kyc_status ?? "").toLowerCase();
  const name = answer.data?.kyc_verified_name?.trim() || null;
  if (answer.data?.kyc_calls_blocked === false || /^(verified|approved|complete|completed|success)$/.test(status)) return { status: "verified", name };
  if (/^(failed|rejected|declined)$/.test(status)) return { status: "failed", name };
  return { status: "pending", name };
}

// ---------- The sub-account's SIP login and trunks ----------

export type SipSetup = {
  domain: string;
  username: string;
  password: string;
  credentialId: string;
  outboundTrunkId: string;
  inboundTrunkId: string;
};

/**
 * Makes the sub-account's SIP login, the outbound trunk our engine dials through (TCP, as the
 * platform's), and the inbound trunk that sends its numbers' calls to our engine. Whatever is
 * already made (`have`) is kept, so a failed step can be retried. Answers what there is.
 */
export async function setUpSip(account: VobizAuth, have: Partial<SipSetup>): Promise<{ ok: true; sip: SipSetup } | { ok: false; message: string; partial: Partial<SipSetup> }> {
  const sip: Partial<SipSetup> = { ...have };
  const address = process.env.LIVEKIT_SIP_URI?.trim();
  if (!address) return { ok: false, message: "LIVEKIT_SIP_URI not set", partial: sip };

  if (!sip.credentialId || !sip.username || !sip.password) {
    const username = `rf${randomBytes(5).toString("hex")}`;
    const password = randomBytes(18).toString("base64url");
    const made = await call<{ id?: string }>("POST", `Account/${account.id}/credentials`, { username, password }, account);
    if (!made.ok || !made.data?.id) return { ok: false, message: `SIP login: ${made.ok ? "no id" : failed(made)}`, partial: sip };
    Object.assign(sip, { credentialId: made.data.id, username, password });
  }
  if (!sip.outboundTrunkId || !sip.domain) {
    const made = await call<{ trunk_id?: string; trunk_domain?: string }>(
      "POST",
      `Account/${account.id}/trunks`,
      { name: "Repeat Free calls", trunk_direction: "outbound", trunk_status: "enabled", transport: "tcp", credential_uuid: sip.credentialId },
      account
    );
    if (!made.ok || !made.data?.trunk_id || !made.data.trunk_domain) return { ok: false, message: `outbound trunk: ${made.ok ? "no id" : failed(made)}`, partial: sip };
    Object.assign(sip, { outboundTrunkId: made.data.trunk_id, domain: made.data.trunk_domain });
  }
  if (!sip.inboundTrunkId) {
    // Vobiz's spec names the field sip_uri, but only uri is kept (checked 30 Oct). The address must be
    // the bare host over UDP: with "sip:" in front or over TCP, Vobiz refuses every incoming call with
    // a 404 and never reaches LiveKit (found on +918064264611, 26 Nov).
    const host = address.replace(/^sips?:/i, "");
    const uri = await call<{ id?: string }>("POST", `Account/${account.id}/origination-uris`, { name: "Repeat Free engine", uri: host, sip_uri: host, priority: 1, transport: "udp" }, account);
    if (!uri.ok || !uri.data?.id) return { ok: false, message: `engine address: ${uri.ok ? "no id" : failed(uri)}`, partial: sip };
    const made = await call<{ trunk_id?: string }>(
      "POST",
      `Account/${account.id}/trunks`,
      { name: "Repeat Free incoming", trunk_direction: "inbound", trunk_status: "enabled", transport: "udp", primary_uri_uuid: uri.data.id, inbound_destination: host },
      account
    );
    if (!made.ok || !made.data?.trunk_id) return { ok: false, message: `inbound trunk: ${made.ok ? "no id" : failed(made)}`, partial: sip };
    sip.inboundTrunkId = made.data.trunk_id;
  }
  return { ok: true, sip: sip as SipSetup };
}

/** Sends the number's incoming calls through the sub-account's inbound trunk to our engine. */
export async function routeIncoming(e164: string, trunkId: string, account: VobizAuth): Promise<{ ok: true } | { ok: false; message: string }> {
  const answer = await call("POST", `Account/${account.id}/numbers/${encodeURIComponent(e164)}/assign`, { trunk_group_id: trunkId }, account);
  // 400 is also what Vobiz answers for a number already on a trunk.
  return answer.ok || (answer.status === 400 && /already/i.test(answer.message)) ? { ok: true } : { ok: false, message: failed(answer) };
}

/** Best effort: stops the number's incoming calls reaching our engine once it leaves an owner. */
export async function unrouteIncoming(e164: string, account: VobizAuth): Promise<void> {
  const answer = await call("DELETE", `Account/${account.id}/numbers/${encodeURIComponent(e164)}/assign`, undefined, account);
  if (!answer.ok && answer.status !== 404) console.warn(`[Numbers] couldn't unassign ${e164} on Vobiz: ${failed(answer)}`);
}

/**
 * Moves a number a business gave back from its sub-account to our main account's pool, off its KYC.
 * Vobiz refuses within 15 days of the number's last call; answers why, for the email to us.
 */
export async function takeBackNumber(e164: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const answer = await call("DELETE", `account/${mainAccount()?.id}/numbers/${encodeURIComponent(e164)}/assign-subaccount`);
  return answer.ok ? { ok: true } : { ok: false, message: failed(answer) };
}
