import { metaCloud } from "@/lib/whatsapp/meta-cloud";
import { metaOnboarding } from "@/lib/whatsapp/meta-onboarding";
import type { WhatsAppOnboarding, WhatsAppProvider, WhatsAppProviderId, WhatsAppTemplateManager } from "@/lib/whatsapp/provider";

/**
 * The two-way providers: they send, take webhooks and manage templates. AiSensy numbers only send
 * their owner's API campaign (aisensy.ts, send-campaign.ts), so they never come through here.
 */
const PROVIDERS: Partial<Record<WhatsAppProviderId, { provider: WhatsAppProvider; templates: WhatsAppTemplateManager }>> = {
  meta: { provider: metaCloud, templates: metaOnboarding },
};

/** The provider a number sends and gets its webhooks through: its sender row's provider. */
export function getWhatsAppProvider(id: WhatsAppProviderId = "meta"): WhatsAppProvider {
  return (PROVIDERS[id] ?? PROVIDERS.meta!).provider;
}

/** Where a number's follow-up templates are submitted and checked. */
export function getTemplateManager(id: WhatsAppProviderId = "meta"): WhatsAppTemplateManager {
  return (PROVIDERS[id] ?? PROVIDERS.meta!).templates;
}

/** How a business connects its own number through Meta (Embedded Signup). AiSensy numbers connect with their API key. */
export function getWhatsAppOnboarding(): WhatsAppOnboarding {
  return metaOnboarding;
}
