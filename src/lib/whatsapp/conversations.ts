import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, WhatsAppConversation } from "@/lib/database.types";
import { storedPhoneVariants } from "@/lib/phone";

type AdminClient = SupabaseClient<Database>;

/** The business's newest lead with this number, so a chat started by the customer still links to their calls. */
async function findLeadIdByPhone(supabase: AdminClient, businessId: string, e164: string): Promise<string | null> {
  const { data } = await supabase
    .from("leads")
    .select("id")
    .eq("business_id", businessId)
    .in("phone", storedPhoneVariants(e164))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * The business's thread with this customer, made on first contact. A follow-up links it to
 * the lead it was sent for, so the thread shows that lead's latest call.
 */
export async function conversationFor(
  supabase: AdminClient,
  businessId: string,
  customerPhone: string,
  link: { leadId?: string | null; customerName?: string | null } = {}
): Promise<WhatsAppConversation> {
  const find = () =>
    supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("business_id", businessId)
      .eq("customer_phone", customerPhone)
      .maybeSingle();

  const { data: existing, error: findError } = await find();
  if (findError) throw new Error(`Could not read the conversation: ${findError.message}`);
  if (existing) {
    const patch: Partial<WhatsAppConversation> = {};
    if (link.leadId && existing.lead_id !== link.leadId) patch.lead_id = link.leadId;
    if (link.customerName && !existing.customer_name) patch.customer_name = link.customerName;
    if (!Object.keys(patch).length) return existing;
    await supabase.from("whatsapp_conversations").update(patch).eq("id", existing.id);
    return { ...existing, ...patch };
  }

  const { data: created, error } = await supabase
    .from("whatsapp_conversations")
    .insert({
      business_id: businessId,
      customer_phone: customerPhone,
      customer_name: link.customerName ?? null,
      lead_id: link.leadId ?? (await findLeadIdByPhone(supabase, businessId, customerPhone)),
    })
    .select("*")
    .single();
  if (created) return created;
  // 23505: another webhook started the same thread a moment ago.
  if (error?.code === "23505") {
    const { data: raced } = await find();
    if (raced) return raced;
  }
  throw new Error(`Could not start the conversation: ${error?.message ?? "unknown error"}`);
}
