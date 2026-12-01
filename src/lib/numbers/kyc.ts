/**
 * KYC for numbers bought through us (docs/11, step 2). Before its first purchase a business is
 * verified on Vobiz's own KYC page: PAN + Aadhaar (DigiLocker) for an individual, PAN + GSTIN for a
 * company, by OTP, no uploads. The first "Verify" makes the business a Vobiz sub-account of ours
 * (vobiz.ts) and sends the owner to Vobiz's page, which sends them back to the Phone numbers page.
 * Where it stands is always read from Vobiz itself (on that return, on the page, and when Vobiz's
 * webhook says it moved), never taken from what reaches us. Once verified, the business's numbers
 * are bought into its sub-account, and its first purchase makes the SIP login and trunks its calls
 * use (ensureSip).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, NumberAccount } from "@/lib/database.types";
import { isMissingTable } from "@/lib/supabase/rpc";
import { BUSINESS_TYPES, canBuyNumbers, createSubAccount, kycLink, kycState, setUpSip, updateSubAccount, type BusinessType, type SipSetup, type VobizAuth } from "@/lib/numbers/vobiz";
import { canEncryptTokens, decryptSecret, encryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

// Vobiz is asked about a pending KYC at most this often by page loads and its webhook, and at most
// every few seconds when the owner asks.
const RECHECK_MS = 20_000;
const ASKED_RECHECK_MS = 5_000;

type Problem = { ok: false; error: string; status: number };
const problem = (error: string, status = 400): Problem => ({ ok: false, error, status });

/** What the page shows of a business's KYC. "none" until the owner starts it. */
export type KycView = { status: "none" | "pending" | "verified" | "failed"; name: string | null; businessType: string | null; email: string | null };

export async function readAccount(supabase: AdminClient, businessId: string): Promise<NumberAccount | null> {
  const { data, error } = await supabase.from("number_accounts").select("*").eq("business_id", businessId).maybeSingle();
  return error ? null : (data ?? null);
}

export function kycView(row: NumberAccount | null): KycView {
  if (!row) return { status: "none", name: null, businessType: null, email: null };
  return { status: row.kyc_status, name: row.kyc_name, businessType: row.business_type, email: row.email };
}

/** Asks Vobiz where an unfinished KYC stands and saves it. Not more often than RECHECK_MS unless `asked`. */
export async function refreshKyc(supabase: AdminClient, row: NumberAccount, asked = false): Promise<NumberAccount> {
  if (row.kyc_status === "verified") return row;
  const since = row.kyc_checked_at ? Date.now() - Date.parse(row.kyc_checked_at) : Infinity;
  if (since < (asked ? ASKED_RECHECK_MS : RECHECK_MS)) return row;
  const now = new Date().toISOString();
  const state = await kycState(row.vobiz_account);
  const update: Partial<NumberAccount> = state
    ? { kyc_status: state.status, kyc_name: state.name ?? row.kyc_name, kyc_checked_at: now, updated_at: now }
    : { kyc_checked_at: now };
  const { data } = await supabase.from("number_accounts").update(update).eq("business_id", row.business_id).select("*").maybeSingle();
  return data ?? { ...row, ...update };
}

function readEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/**
 * "Verify my business": makes the business's sub-account the first time (or changes its business
 * type or email), then answers a fresh link to Vobiz's KYC page. The owner comes back to
 * `origin`'s Phone numbers page; Vobiz's result goes to `webhookBase`'s webhook.
 */
export async function startKyc(
  supabase: AdminClient,
  owner: { businessId: string; userId: string },
  body: Record<string, unknown>,
  origin: string,
  webhookBase: string | null
): Promise<{ ok: true; url: string } | Problem> {
  if (!canBuyNumbers() || !canEncryptTokens()) return problem("Buying numbers isn't switched on yet.", 503);
  const businessType = BUSINESS_TYPES.find((t) => t.id === body.businessType)?.id as BusinessType | undefined;
  if (!businessType) return problem("Choose what kind of business it is.");
  const email = readEmail(body.email);
  if (!email) return problem("Enter an email address Vobiz can reach you at.");

  let row = await readAccount(supabase, owner.businessId);
  if (row?.kyc_status === "verified") return problem("Your business is already verified.", 409);

  if (!row) {
    // Before phase 57 the sub-account would be made on Vobiz and then not saved.
    const { error: missing } = await supabase.from("number_accounts").select("business_id").limit(0);
    if (missing) return problem(isMissingTable(missing) ? "Buying numbers isn't switched on yet." : "Couldn't start the verification. Try again.", isMissingTable(missing) ? 503 : 500);
    const { data: business } = await supabase.from("businesses").select("name").eq("id", owner.businessId).maybeSingle();
    const made = await createSubAccount({ name: business?.name?.trim() || `Business ${owner.businessId.slice(0, 8)}`, email, businessType });
    if (!made.ok) {
      console.error(`[Numbers] couldn't make a Vobiz sub-account for ${owner.businessId}: ${made.message}`);
      return problem("Couldn't start the verification. Try again in a minute.", 502);
    }
    const { data: saved, error } = await supabase
      .from("number_accounts")
      .insert({
        business_id: owner.businessId,
        vobiz_account: made.auth.id,
        vobiz_token: encryptSecret(made.auth.token),
        business_type: businessType,
        email,
        created_by: owner.userId,
      })
      .select("*")
      .single();
    if (error || !saved) {
      // 23505: a second click made one at the same moment; that one is used, and this one is spare.
      console.error(`[Numbers] Vobiz sub-account ${made.auth.id} for ${owner.businessId} wasn't saved: ${error?.message}`);
      row = await readAccount(supabase, owner.businessId);
      if (!row) return problem(isMissingTable(error) ? "Buying numbers isn't switched on yet." : "Couldn't start the verification. Try again.", isMissingTable(error) ? 503 : 500);
    } else {
      row = saved;
    }
  } else if (row.business_type !== businessType || row.email !== email) {
    await updateSubAccount(row.vobiz_account, {
      ...(row.business_type !== businessType ? { businessType } : {}),
      ...(row.email !== email ? { email } : {}),
    });
    const now = new Date().toISOString();
    await supabase.from("number_accounts").update({ business_type: businessType, email, updated_at: now }).eq("business_id", row.business_id);
  }

  const link = await kycLink(row.vobiz_account, `${origin}/dashboard/numbers?buy&kyc=done`, webhookBase ? `${webhookBase}/api/phone-numbers/kyc/webhook` : null);
  if (!link.ok) {
    console.error(`[Numbers] couldn't open a KYC session for ${row.vobiz_account}: ${link.message}`);
    return problem("Couldn't open the verification. Try again in a minute.", 502);
  }
  // Trying again after a failed check starts over.
  if (row.kyc_status === "failed") await supabase.from("number_accounts").update({ kyc_status: "pending" }).eq("business_id", row.business_id);
  return { ok: true, url: link.url };
}

/** The sub-account's API login, for buying into it and for its trunks. */
export function accountAuth(row: NumberAccount): VobizAuth {
  return { id: row.vobiz_account, token: decryptSecret(row.vobiz_token) };
}

/** The sub-account's SIP login and trunks: made at its first purchase, then kept. Saves whatever got made. */
export async function ensureSip(supabase: AdminClient, row: NumberAccount): Promise<{ ok: true; sip: SipSetup } | { ok: false; message: string }> {
  const have: Partial<SipSetup> = {
    domain: row.sip_domain ?? undefined,
    username: row.sip_username ?? undefined,
    password: row.sip_password ? decryptSecret(row.sip_password) : undefined,
    credentialId: row.credential_id ?? undefined,
    outboundTrunkId: row.outbound_trunk_id ?? undefined,
    inboundTrunkId: row.inbound_trunk_id ?? undefined,
  };
  if (Object.values(have).every(Boolean)) return { ok: true, sip: have as SipSetup };
  const set = await setUpSip(accountAuth(row), have);
  const got = set.ok ? set.sip : set.partial;
  await supabase
    .from("number_accounts")
    .update({
      sip_domain: got.domain ?? null,
      sip_username: got.username ?? null,
      sip_password: got.password ? encryptSecret(got.password) : null,
      credential_id: got.credentialId ?? null,
      outbound_trunk_id: got.outboundTrunkId ?? null,
      inbound_trunk_id: got.inboundTrunkId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("business_id", row.business_id);
  return set.ok ? set : { ok: false, message: set.message };
}

/** The first sub-account id ("SA_…") anywhere in Vobiz's webhook body. */
function subAccountIn(value: unknown, depth = 0): string | null {
  if (typeof value === "string") return /^SA_[A-Z0-9]{4,32}$/.test(value) ? value : null;
  if (!value || typeof value !== "object" || depth > 3) return null;
  for (const item of Object.values(value)) {
    const found = subAccountIn(item, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Vobiz's word that a KYC moved on: Vobiz is asked itself, so a made-up post can't verify anyone. */
export async function kycWebhook(supabase: AdminClient, body: unknown): Promise<boolean> {
  const subAccount = subAccountIn(body);
  if (!subAccount) return false;
  const { data: row } = await supabase.from("number_accounts").select("*").eq("vobiz_account", subAccount).maybeSingle();
  if (!row) return false;
  await refreshKyc(supabase, row);
  return true;
}
