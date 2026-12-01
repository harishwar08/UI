import type { WhatsAppProviderId } from "@/lib/database.types";

/**
 * The waba_id a Meta number is saved under when its owner connected it with their own app's access
 * token. They give only the number's id and the token, so its account isn't known; the marker keeps
 * the platform's own follow-up templates and webhook calls off it.
 */
export const metaTokenAccountId = (businessId: string) => `token:${businessId}`;

/**
 * Whether a number sends its owner's own approved template, with the values and timing of their
 * setup (send-campaign.ts): an AiSensy number, or a Meta number on its owner's token. A number
 * connected through Meta's signup popup sends the platform's follow-up templates and takes replies.
 */
export function sendsOwnTemplate(sender: { provider?: WhatsAppProviderId | null; waba_id?: string }): boolean {
  return sender.provider === "aisensy" || Boolean(sender.waba_id?.startsWith("token:"));
}
