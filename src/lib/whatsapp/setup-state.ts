import type { WhatsAppAsset, WhatsAppProviderId, WhatsAppSender, WhatsAppTemplate } from "@/lib/database.types";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import type { WhatsAppCampaign } from "@/lib/whatsapp/settings";
import { FALLBACK_LANGUAGE, FOLLOWUP_TEMPLATES } from "@/lib/whatsapp/templates";

type Template = Pick<WhatsAppTemplate, "name" | "language" | "status" | "rejected_reason">;

export type SetupState = {
  connected: boolean;
  /** Why the connected number can't send, if it can't. */
  numberProblem: string | null;
  /**
   * What the first message needs is in place: for a number connected through Meta's signup, the photo
   * template approved in English, which every follow-up can fall back to; for one that sends its
   * owner's own template (AiSensy, or Meta on the owner's token), that template set up.
   */
  templatesReady: boolean;
  templatesWaiting: boolean;
  rejected: Template[];
  /** Photos and PDFs that are on: what can open a follow-up. */
  openers: number;
  enabled: boolean;
  /** Everything a follow-up needs is in place. */
  ready: boolean;
};

export function setupState(
  sender: (Pick<WhatsAppSender, "status" | "enabled"> & { provider?: WhatsAppProviderId; waba_id?: string }) | null,
  templates: Template[],
  materials: Pick<WhatsAppAsset, "kind" | "enabled">[],
  enabled: boolean,
  campaign: WhatsAppCampaign | null = null
): SetupState {
  const numberProblem = !sender ? null : !sender.enabled ? "turned off" : sender.status !== "connected" ? sender.status : null;
  const ownTemplate = Boolean(sender && sendsOwnTemplate(sender));
  const templatesReady = ownTemplate
    ? Boolean(campaign)
    : templates.some((t) => t.name === FOLLOWUP_TEMPLATES.image.name && t.language === FALLBACK_LANGUAGE && t.status === "approved");
  const usable = materials.filter((m) => m.enabled && m.kind !== "video");
  const openers = usable.length;
  // The owner's template needs a file only when its header takes one, and then one of that kind.
  const hasFiles = ownTemplate
    ? !campaign || campaign.header === "none" || usable.some((m) => m.kind === campaign.header)
    : openers > 0;
  const connected = Boolean(sender);
  return {
    connected,
    numberProblem,
    templatesReady,
    templatesWaiting: !ownTemplate && templates.some((t) => t.status === "pending"),
    rejected: ownTemplate ? [] : templates.filter((t) => t.status === "rejected"),
    openers,
    enabled,
    ready: connected && !numberProblem && templatesReady && hasFiles && enabled,
  };
}
