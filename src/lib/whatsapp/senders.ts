import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, WhatsAppProviderId, WhatsAppSender } from "@/lib/database.types";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import type { WhatsAppCredentials } from "@/lib/whatsapp/provider";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

export type ConnectedSender = WhatsAppSender & { credentials: WhatsAppCredentials };

/**
 * The id an AiSensy number is saved under. AiSensy's API key doesn't say which number it sends
 * from, and phone_number_id must be unique, so it is the business's own.
 */
export const aisensySenderId = (businessId: string) => `aisensy:${businessId}`;

/**
 * The token a number sends with: its own, from its business's signup or AiSensy API key, or the
 * platform's WHATSAPP_ACCESS_TOKEN for Meta numbers kept in the platform's own WhatsApp account.
 * Null when there is none or it can't be decrypted, so the number counts as not connected.
 */
function credentialsOf(sender: WhatsAppSender): WhatsAppCredentials | null {
  let token: string | undefined;
  try {
    token = sender.access_token_encrypted
      ? decryptSecret(sender.access_token_encrypted)
      : sender.provider === "aisensy"
        ? undefined
        : process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  } catch (err) {
    console.error(`[WhatsApp] Could not decrypt the token of ${sender.phone_number_id}: ${(err as Error).message}`);
    return null;
  }
  return token ? { phoneNumberId: sender.phone_number_id, accessToken: token } : null;
}

function connected(sender: WhatsAppSender | null): ConnectedSender | null {
  if (!sender) return null;
  // Rows from before the phase 29 migration have no provider: they are all Meta's.
  const withProvider = { ...sender, provider: sender.provider ?? "meta" };
  const credentials = credentialsOf(withProvider);
  return credentials ? { ...withProvider, credentials } : null;
}

/**
 * The number a business sends from, if it has one that may send. Looked up by the business
 * the lead belongs to, never from a request, so no business can send from another's number.
 */
export async function loadBusinessSender(supabase: AdminClient, businessId: string): Promise<ConnectedSender | null> {
  const { data, error } = await supabase.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle();
  if (error) {
    // Before the phase 27 migration there is no table, and so no number.
    if (!beforeWhatsAppMigration(error)) console.warn("[WhatsApp] Could not read the sender:", error.message);
    return null;
  }
  if (!data || !data.enabled || data.status !== "connected") return null;
  return connected(data);
}

/**
 * The number a webhook event is about, routed by phone_number_id and checked against its account
 * and against the service the webhook came through.
 */
export async function findSenderByNumber(
  supabase: AdminClient,
  phoneNumberId: string,
  wabaId: string | null,
  provider: WhatsAppProviderId = "meta"
): Promise<ConnectedSender | null> {
  const { data } = await supabase.from("whatsapp_senders").select("*").eq("phone_number_id", phoneNumberId).maybeSingle();
  if (!data || (wabaId && data.waba_id !== wabaId) || (data.provider ?? "meta") !== provider) return null;
  return connected(data);
}
