import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import type { WhatsAppCredentials } from "@/lib/whatsapp/provider";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

const MAX_TOKEN = 1000;

/**
 * The Phone number ID and token the Meta setup form sends with: the token pasted in the form, or
 * else the one saved for the business's Meta number on its own token. Never another business's:
 * the saved one is looked up by the business the owner was checked against.
 */
export async function metaFormCredentials(
  supabase: AdminClient,
  businessId: string,
  body: { phoneNumberId?: unknown; accessToken?: unknown } | null
): Promise<{ credentials: WhatsAppCredentials } | { error: string; status: number }> {
  const phoneNumberId = typeof body?.phoneNumberId === "string" ? body.phoneNumberId.replace(/\s/g, "") : "";
  if (!/^\d{5,30}$/.test(phoneNumberId)) {
    return { error: "Copy the Phone number ID from WhatsApp → API Setup in your Meta app. It is a long string of digits, not your phone number.", status: 400 };
  }

  const pasted = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
  if (pasted.length > MAX_TOKEN || /\s/.test(pasted)) return { error: "That doesn't look like a Meta access token.", status: 400 };
  if (pasted) return { credentials: { phoneNumberId, accessToken: pasted } };

  // Every column, so this works whether or not the phase 29 migration has added provider.
  const { data: sender, error } = await supabase.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle();
  if (beforeWhatsAppMigration(error)) return { error: "WhatsApp isn't set up in the database yet.", status: 503 };
  if (!sender || (sender.provider ?? "meta") !== "meta" || !sendsOwnTemplate(sender) || !sender.access_token_encrypted) {
    return { error: "Paste your permanent access token.", status: 400 };
  }
  try {
    return { credentials: { phoneNumberId, accessToken: decryptSecret(sender.access_token_encrypted) } };
  } catch {
    return { error: "The saved token can't be read. Paste it again.", status: 400 };
  }
}
