/**
 * How an AI employee follows up on WhatsApp, stored in ai_employees.whatsapp_settings.
 * WhatsApp is on by default: nothing is sent anyway until the business has a connected
 * number and at least one material to send.
 */
export type WhatsAppSettings = {
  enabled: boolean;
  /** Most files one follow-up sends, the first message included. */
  maxFiles: number;
  /**
   * What a number that sends its owner's own template sends (AiSensy, or Meta on the owner's token);
   * null until the owner sets it up. Numbers connected through Meta's signup don't use it.
   */
  campaign: WhatsAppCampaign | null;
};

/** Where one of a template's {{1}}, {{2}}… values comes from. */
export type CampaignVariableSource = "customer_name" | "business_name" | "agent_name" | "customer_phone" | "asked_for" | "custom";

export type CampaignVariable = {
  source: CampaignVariableSource;
  /** The words to send, for "custom"; empty for the others. */
  text: string;
};

/**
 * The owner's own approved template and when it goes. On AiSensy the owner wraps the template in an
 * API campaign set Live, and the platform names that campaign; on Meta the platform names the
 * template itself, in its language. Either way it fills the template's {{1}}, {{2}}… in order, and
 * it goes during the call when the agent decides to, after the call, or both.
 */
export type WhatsAppCampaign = {
  /** AiSensy's API campaign name, or the Meta template's name. */
  campaignName: string;
  /** The Meta template's language code, e.g. "en" or "en_US"; AiSensy's campaign knows its own. */
  language: string;
  variables: CampaignVariable[];
  /**
   * The template's header: the photo or document the caller asked for goes in it. "none" for a
   * text-only template, or one whose campaign carries its own file.
   */
  header: "none" | "image" | "document";
  duringCall: boolean;
  /** When during the call the agent should send it, in the owner's words. */
  duringCallWhen: string;
  afterCall: boolean;
  /** After the call: only to callers who asked for details, or to everyone who answered. */
  afterCallTo: "asked" | "everyone";
};

export const DEFAULT_WHATSAPP_SETTINGS: WhatsAppSettings = { enabled: true, maxFiles: 5, campaign: null };

const MAX_FILES_LIMIT = 10;

export const CAMPAIGN_VARIABLE_SOURCES: CampaignVariableSource[] = [
  "customer_name",
  "business_name",
  "agent_name",
  "customer_phone",
  "asked_for",
  "custom",
];
export const MAX_CAMPAIGN_VARIABLES = 10;
export const MAX_CAMPAIGN_NAME = 200;
export const MAX_CUSTOM_TEXT = 200;
export const MAX_DURING_CALL_WHEN = 500;
export const MAX_LANGUAGE = 15;
/** How Meta names a template's language: "en", "te", "en_US", "pt_BR". */
const LANGUAGE_CODE = /^[a-z]{2,3}(_[A-Z]{2})?$/;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** A campaign as saved, or null without a campaign name. Checks nothing else: saving does (campaignProblem). */
export function sanitizeCampaign(raw: unknown): WhatsAppCampaign | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const campaignName = text(value.campaignName, MAX_CAMPAIGN_NAME);
  if (!campaignName) return null;
  const variables = (Array.isArray(value.variables) ? value.variables : [])
    .slice(0, MAX_CAMPAIGN_VARIABLES)
    .map((item): CampaignVariable => {
      const v = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const source = CAMPAIGN_VARIABLE_SOURCES.find((s) => s === v.source) ?? "custom";
      return { source, text: source === "custom" ? text(v.text, MAX_CUSTOM_TEXT) : "" };
    });
  return {
    campaignName,
    language: text(value.language, MAX_LANGUAGE) || "en",
    variables,
    header: value.header === "image" || value.header === "document" ? value.header : "none",
    duringCall: value.duringCall === true,
    duringCallWhen: text(value.duringCallWhen, MAX_DURING_CALL_WHEN),
    afterCall: value.afterCall !== false,
    afterCallTo: value.afterCallTo === "everyone" ? "everyone" : "asked",
  };
}

/** Why a campaign can't be saved as it is, in words for the owner, or null when it can. */
export function campaignProblem(
  campaign: WhatsAppCampaign | null,
  duringCallAvailable: boolean,
  provider: "aisensy" | "meta" = "aisensy"
): string | null {
  if (!campaign) return provider === "meta" ? "Enter your template's name, exactly as in WhatsApp Manager." : "Enter the name of your API campaign in AiSensy.";
  if (provider === "meta" && !LANGUAGE_CODE.test(campaign.language)) {
    return "Enter the template's language code as WhatsApp Manager shows it, e.g. en, en_US or te.";
  }
  if (campaign.variables.some((v) => v.source === "custom" && !v.text)) return "Fill in the text for each fixed-text variable.";
  if (!campaign.duringCall && !campaign.afterCall) return "Choose when it should send: during the call, after it ends, or both.";
  if (campaign.duringCall && !duringCallAvailable) return "Sending during the call isn't switched on for this platform yet. Choose after the call.";
  if (campaign.duringCall && !campaign.duringCallWhen) return "Say when during the call your AI employee should send it.";
  return null;
}

export function sanitizeWhatsAppSettings(raw: unknown): WhatsAppSettings {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const maxFiles = Number(value.maxFiles);
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULT_WHATSAPP_SETTINGS.enabled,
    maxFiles:
      Number.isInteger(maxFiles) && maxFiles >= 1 ? Math.min(maxFiles, MAX_FILES_LIMIT) : DEFAULT_WHATSAPP_SETTINGS.maxFiles,
    campaign: sanitizeCampaign(value.campaign),
  };
}
