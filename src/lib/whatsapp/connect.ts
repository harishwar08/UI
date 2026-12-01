import type { SupabaseClient } from "@supabase/supabase-js";
import { randomInt } from "crypto";

import type { Database, WhatsAppTemplate } from "@/lib/database.types";
import { exampleDocument, exampleImage } from "@/lib/whatsapp/example-media";
import { getTemplateManager, getWhatsAppOnboarding, getWhatsAppProvider } from "@/lib/whatsapp/index";
import { metaTokenAccountId, sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { aisensySenderId, loadBusinessSender } from "@/lib/whatsapp/senders";
import { sanitizeWhatsAppSettings, type WhatsAppSettings } from "@/lib/whatsapp/settings";
import { FOLLOWUP_TEMPLATE_NAMES, followupTemplateDefinitions } from "@/lib/whatsapp/templates";
import { canEncryptTokens, decryptSecret, encryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

export type SignupResult = {
  code: string;
  wabaId: string;
  /** Missing from some signups of a WhatsApp Business app number; looked up from the account then. */
  phoneNumberId: string | null;
  metaBusinessId: string | null;
  /** "coexistence": the number stays on the owner's WhatsApp Business app too. */
  mode: "new" | "coexistence";
};

export type ConnectOutcome = { ok: true; displayPhone: string } | { ok: false; error: string };

const fail = (error: string): ConnectOutcome => ({ ok: false, error });

/**
 * Connects the number a business just chose in Meta's signup popup: swaps the signup code for
 * the business's own token (kept encrypted), sends its account's webhooks here, puts a new
 * number on the Cloud API, or for a WhatsApp Business app number asks for its contacts and past
 * chats. Templates are submitted afterwards by syncFollowupTemplates, which takes a while.
 */
export async function connectBusinessNumber(supabase: AdminClient, businessId: string, signup: SignupResult): Promise<ConnectOutcome> {
  if (!canEncryptTokens()) return fail("The platform can't store WhatsApp tokens yet (WHATSAPP_TOKEN_KEY is not set). Ask the platform team.");
  const onboarding = getWhatsAppOnboarding();

  let token: string;
  try {
    // First: the code is only good for 30 seconds.
    token = await onboarding.exchangeSignupCode(signup.code);
  } catch (err) {
    console.error("[WhatsApp connect] Code exchange failed:", err);
    return fail("Meta didn't accept the sign-in in time. Please connect again.");
  }

  // The number must be one of the account the business just signed in with, whatever the page reported.
  let numbers: string[];
  try {
    numbers = await onboarding.phoneNumberIds(token, signup.wabaId);
  } catch (err) {
    return fail(`Could not read your WhatsApp account: ${(err as Error).message}`);
  }
  const phoneNumberId = signup.phoneNumberId ?? numbers[0] ?? null;
  if (!phoneNumberId) return fail("Your WhatsApp account has no phone number yet. Connect again and add one in the popup.");
  if (!numbers.includes(phoneNumberId)) return fail("That number isn't in the WhatsApp account you signed in with. Please connect again.");

  const [{ data: taken }, { data: previous }] = await Promise.all([
    supabase.from("whatsapp_senders").select("business_id").eq("phone_number_id", phoneNumberId).neq("business_id", businessId).maybeSingle(),
    supabase.from("whatsapp_senders").select("phone_number_id, pin_encrypted").eq("business_id", businessId).maybeSingle(),
  ]);
  if (taken) return fail("This number is already connected to another business on the platform.");

  try {
    await onboarding.subscribeToWebhooks(token, signup.wabaId);
  } catch (err) {
    return fail(`Could not link your WhatsApp account to the platform: ${(err as Error).message}`);
  }

  let pin: string | null = null;
  if (signup.mode === "new") {
    // Reconnecting the same number keeps its PIN, which Meta checks on a second registration.
    const kept = previous?.phone_number_id === phoneNumberId && previous.pin_encrypted ? safeDecrypt(previous.pin_encrypted) : null;
    pin = kept ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      await onboarding.registerNumber(token, phoneNumberId, pin);
    } catch (err) {
      return fail(`Meta couldn't switch on your number for sending: ${(err as Error).message}`);
    }
  }

  const info = await getWhatsAppProvider("meta")
    .numberInfo({ phoneNumberId, accessToken: token })
    .catch(() => null);

  const now = new Date().toISOString();
  const { error } = await supabase.from("whatsapp_senders").upsert(
    {
      business_id: businessId,
      phone_number_id: phoneNumberId,
      waba_id: signup.wabaId,
      meta_business_id: signup.metaBusinessId,
      display_phone: info?.displayPhone ?? null,
      verified_name: info?.verifiedName ?? null,
      quality_rating: info?.qualityRating ?? null,
      access_token_encrypted: encryptSecret(token),
      pin_encrypted: pin ? encryptSecret(pin) : null,
      onboarding_type: signup.mode,
      status: "connected",
      enabled: true,
      connected_at: now,
      sync_requested_at: null,
      history_sync_status: null,
      history_sync_progress: null,
      sync_error: null,
    },
    { onConflict: "business_id" }
  );
  if (error) return fail(`Could not save the number: ${error.message}`);

  if (signup.mode === "coexistence") await requestAppSync(supabase, businessId, token, phoneNumberId);
  return { ok: true, displayPhone: info?.displayPhone ?? phoneNumberId };
}

/**
 * Saves the API key of the business's AiSensy project, which every one of its AI employees sends
 * with. AiSensy has no call that checks a key without sending, so a test send is the check (the
 * setup form's "Send a test"). Replaces a Meta number the business had.
 */
export async function saveAisensyKey(supabase: AdminClient, businessId: string, apiKey: string): Promise<{ error: string | null }> {
  if (!canEncryptTokens()) return { error: "The platform can't store WhatsApp keys yet (WHATSAPP_TOKEN_KEY is not set). Ask the platform team." };
  const id = aisensySenderId(businessId);
  const { error } = await supabase.from("whatsapp_senders").upsert(
    {
      business_id: businessId,
      provider: "aisensy",
      phone_number_id: id,
      waba_id: id,
      meta_business_id: null,
      display_phone: null,
      verified_name: null,
      quality_rating: null,
      messaging_limit: null,
      access_token_encrypted: encryptSecret(apiKey),
      webhook_secret_encrypted: null,
      pin_encrypted: null,
      // The business's own account, as after Meta's signup with a new number.
      onboarding_type: "new",
      status: "connected",
      enabled: true,
      connected_at: new Date().toISOString(),
      sync_requested_at: null,
      history_sync_status: null,
      history_sync_progress: null,
      sync_error: null,
    },
    { onConflict: "business_id" }
  );
  return { error: error ? `Could not save the API key: ${error.message}` : null };
}

/**
 * Saves a Meta number the owner connects with their own Meta app: its Phone number ID and a
 * permanent system-user token. Meta is asked about the number with that token first, so a wrong ID
 * or token is refused here, and the number's name shows straight away. It sends the owner's own
 * template (send-campaign.ts); replies and delivery reports go to the owner's app, not here.
 * Replaces any number the business had.
 */
export async function saveMetaToken(
  supabase: AdminClient,
  businessId: string,
  credentials: { phoneNumberId: string; accessToken: string }
): Promise<ConnectOutcome> {
  if (!canEncryptTokens()) return fail("The platform can't store WhatsApp tokens yet (WHATSAPP_TOKEN_KEY is not set). Ask the platform team.");

  let info;
  try {
    info = await getWhatsAppProvider("meta").numberInfo(credentials);
  } catch (err) {
    return fail(
      `Meta didn't accept this Phone number ID and token: ${(err as Error).message}. Copy the ID from WhatsApp → API Setup, and check the token's system user has your app and WhatsApp account.`
    );
  }

  const { data: taken } = await supabase
    .from("whatsapp_senders")
    .select("business_id")
    .eq("phone_number_id", credentials.phoneNumberId)
    .neq("business_id", businessId)
    .maybeSingle();
  if (taken) return fail("This number is already connected to another business on the platform.");

  const account = metaTokenAccountId(businessId);
  const { error } = await supabase.from("whatsapp_senders").upsert(
    {
      business_id: businessId,
      provider: "meta",
      phone_number_id: credentials.phoneNumberId,
      waba_id: account,
      meta_business_id: null,
      display_phone: info.displayPhone,
      verified_name: info.verifiedName,
      quality_rating: info.qualityRating,
      messaging_limit: null,
      access_token_encrypted: encryptSecret(credentials.accessToken),
      webhook_secret_encrypted: null,
      pin_encrypted: null,
      // The business's own account, as after Meta's signup with a new number.
      onboarding_type: "new",
      status: "connected",
      enabled: true,
      connected_at: new Date().toISOString(),
      sync_requested_at: null,
      history_sync_status: null,
      history_sync_progress: null,
      sync_error: null,
    },
    { onConflict: "business_id" }
  );
  if (error) return fail(`Could not save the number: ${error.message}`);
  return { ok: true, displayPhone: info.displayPhone };
}

/**
 * Changes the WhatsApp settings of every AI employee of the business, keeping what the change
 * doesn't name. A business's employees share one WhatsApp setup, as its pages show it.
 */
export async function saveWhatsAppSettings(
  supabase: AdminClient,
  businessId: string,
  change: Partial<WhatsAppSettings>
): Promise<{ error: { code?: string; message: string } | null }> {
  const { data: employees, error } = await supabase.from("ai_employees").select("id, whatsapp_settings").eq("business_id", businessId);
  if (error) return { error };
  for (const employee of employees ?? []) {
    const settings = { ...sanitizeWhatsAppSettings(employee.whatsapp_settings), ...change };
    const { error: saveError } = await supabase.from("ai_employees").update({ whatsapp_settings: settings }).eq("id", employee.id);
    if (saveError) return { error: saveError };
  }
  return { error: null };
}

function safeDecrypt(value: string): string | null {
  try {
    return decryptSecret(value);
  } catch {
    return null;
  }
}

/** Meta allows it once, within 24 hours of signup; the chats then arrive by webhook. */
async function requestAppSync(supabase: AdminClient, businessId: string, token: string, phoneNumberId: string) {
  const onboarding = getWhatsAppOnboarding();
  const errors: string[] = [];
  for (const what of ["contacts", "history"] as const) {
    try {
      await onboarding.requestAppSync(token, phoneNumberId, what);
    } catch (err) {
      errors.push(`${what}: ${(err as Error).message}`);
    }
  }
  await supabase
    .from("whatsapp_senders")
    .update({
      sync_requested_at: new Date().toISOString(),
      history_sync_status: errors.some((e) => e.startsWith("history")) ? "failed" : "requested",
      sync_error: errors.length ? errors.join("; ").slice(0, 1000) : null,
    })
    .eq("business_id", businessId);
}

/**
 * Makes sure the business's WhatsApp account has every follow-up template, submitting any
 * that are missing, and records where each stands with Meta. Safe to run again: it is also the
 * owner's "check again" while templates wait for review.
 */
export async function syncFollowupTemplates(supabase: AdminClient, businessId: string): Promise<{ error: string | null }> {
  const sender = await loadBusinessSender(supabase, businessId);
  if (!sender) return { error: "No connected WhatsApp number" };
  // AiSensy, or Meta on the owner's token: it sends the template its owner made and had approved.
  if (sendsOwnTemplate(sender)) return { error: null };
  const templates = getTemplateManager(sender.provider);
  const { data: business } = await supabase.from("businesses").select("name").eq("id", businessId).maybeSingle();

  const errors: string[] = [];
  try {
    const existing = await templates.listTemplates(sender.credentials.accessToken, sender.waba_id, FOLLOWUP_TEMPLATE_NAMES);
    const have = new Set(existing.map((t) => `${t.name}:${t.language}`));
    const missing = followupTemplateDefinitions(business?.name ?? "", {
      image: await exampleImage(),
      document: exampleDocument(),
    }).filter((t) => !have.has(`${t.name}:${t.language}`));
    for (const template of missing) {
      try {
        await templates.submitTemplate(sender.credentials.accessToken, sender.waba_id, template);
      } catch (err) {
        errors.push(`${template.name} (${template.language}): ${(err as Error).message}`);
      }
    }

    const states = await templates.listTemplates(sender.credentials.accessToken, sender.waba_id, FOLLOWUP_TEMPLATE_NAMES);
    if (states.length) {
      // A number in the platform's own account shares its templates with other businesses.
      const owner = sender.onboarding_type === "manual" ? null : businessId;
      const { error } = await supabase.from("whatsapp_templates").upsert(
        states.map((t) => ({
          business_id: owner,
          waba_id: sender.waba_id,
          name: t.name,
          language: t.language,
          category: t.category,
          meta_template_id: t.id,
          status: t.status,
          rejected_reason: t.status === "rejected" ? t.rejectedReason : null,
        })),
        { onConflict: "waba_id,name,language" }
      );
      if (error) errors.push(error.message);
    }
  } catch (err) {
    errors.push((err as Error).message);
  }
  if (errors.length) console.warn(`[WhatsApp templates] ${businessId}: ${errors.join("; ")}`);
  return { error: errors.length ? errors[0] : null };
}

/** Takes a business's number off the platform. Its logged messages stay; nothing more is sent or received. */
export async function disconnectBusinessNumber(supabase: AdminClient, businessId: string): Promise<{ error: string | null }> {
  // Every column, so this works whether or not the phase 29 migration has added provider.
  const { data: sender } = await supabase.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle();
  if (!sender) return { error: null };

  // Its own Meta account stops sending webhooks here. The platform's account serves others, so it
  // stays; an AiSensy number, or a Meta one on its owner's token, sends no webhooks here, and that
  // token's app must keep its own.
  const ownMetaAccount = sender.onboarding_type !== "manual" && (sender.provider ?? "meta") === "meta" && !sendsOwnTemplate(sender);
  const token = ownMetaAccount && sender.access_token_encrypted ? safeDecrypt(sender.access_token_encrypted) : null;
  if (token) {
    await getWhatsAppOnboarding()
      .unsubscribeFromWebhooks(token, sender.waba_id)
      .catch((err) => console.warn("[WhatsApp disconnect] Could not unsubscribe:", (err as Error).message));
  }
  const { error } = await supabase.from("whatsapp_senders").delete().eq("business_id", businessId);
  return { error: error?.message ?? null };
}

/** A business's templates as the setup checklist shows them. */
export async function loadTemplateStates(
  supabase: AdminClient,
  wabaId: string
): Promise<Pick<WhatsAppTemplate, "name" | "language" | "status" | "rejected_reason">[]> {
  const { data } = await supabase
    .from("whatsapp_templates")
    .select("name, language, status, rejected_reason")
    .eq("waba_id", wabaId)
    .in("name", FOLLOWUP_TEMPLATE_NAMES);
  return data ?? [];
}
