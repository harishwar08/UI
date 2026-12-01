"use client";

import { useState } from "react";

import { WhatsAppSetupDialog } from "@/components/integrations/WhatsAppSetupDialog";
import { ProviderTile, PROVIDERS } from "@/components/whatsapp/ProviderTile";
import type { CampaignSetupData } from "@/components/whatsapp/CampaignSetup";
import type { WhatsAppProviderId } from "@/lib/database.types";

type Props = {
  businessId: string;
  campaignSetup: CampaignSetupData;
  /** How each stands, e.g. "not set up" or "connected". */
  statuses: Record<WhatsAppProviderId, string>;
};

/** The two ways to send WhatsApp, as tiles on the Integrations page; each opens its setup in a dialog. */
export function WhatsAppProviderTiles({ businessId, campaignSetup, statuses }: Props) {
  const [open, setOpen] = useState<WhatsAppProviderId | null>(null);

  return (
    <>
      {PROVIDERS.map((provider) => (
        <ProviderTile
          key={provider}
          provider={provider}
          status={statuses[provider]}
          selected={open === provider}
          onSelect={() => setOpen(provider)}
        />
      ))}
      {open ? <WhatsAppSetupDialog businessId={businessId} campaignSetup={campaignSetup} initial={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
