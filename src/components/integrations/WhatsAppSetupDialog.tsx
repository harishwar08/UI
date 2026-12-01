"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { AisensyMark, MetaMark } from "@/components/integrations/IntegrationTile";
import { CampaignSetup, type CampaignSetupData } from "@/components/whatsapp/CampaignSetup";
import type { WhatsAppProviderId } from "@/lib/database.types";

const NAME: Record<WhatsAppProviderId, string> = { aisensy: "AiSensy", meta: "Meta Cloud API" };
const MARK: Record<WhatsAppProviderId, () => React.ReactElement> = { aisensy: AisensyMark, meta: MetaMark };
const OTHER: Record<WhatsAppProviderId, WhatsAppProviderId> = { aisensy: "meta", meta: "aisensy" };

type Props = {
  businessId: string;
  campaignSetup: CampaignSetupData;
  /** The provider whose tile was clicked. */
  initial: WhatsAppProviderId;
  onClose: () => void;
};

/**
 * Setting up WhatsApp from its tile on the Integrations page, in a dialog: AiSensy's or Meta's
 * Cloud API's whole setup, with a switch to the other. Mounted open; closing it (Escape, the cross,
 * Cancel, the backdrop or a save) calls onClose.
 */
export function WhatsAppSetupDialog({ businessId, campaignSetup, initial, onClose }: Props) {
  const ids = useId();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  // Where the last press began, so a drag out of the panel onto the backdrop doesn't close it.
  const pressedBackdrop = useRef(false);
  const [provider, setProvider] = useState(initial);
  const Mark = MARK[provider];

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) close();
      }}
      // Tailwind's reset zeroes the margin that centres a modal dialog, so it is restored here.
      className="m-auto hidden max-h-[min(92dvh,60rem)] w-[calc(100%-2rem)] max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/45 open:flex dark:backdrop:bg-black/60"
    >
      <header className="flex items-start gap-4 border-b border-border px-6 py-5 sm:px-8">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-background">
          <Mark />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${ids}-title`} className="font-display text-xl font-semibold text-ink">
            Set up WhatsApp via {NAME[provider]}
          </h2>
          <p className="mt-1 text-sm text-muted">Send a WhatsApp template message during the call, after it ends, or both.</p>
          <button
            type="button"
            onClick={() => setProvider(OTHER[provider])}
            className="mt-2 text-sm font-semibold text-accent hover:underline"
          >
            Not {NAME[provider]}? Use {NAME[OTHER[provider]]} instead
          </button>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-muted transition hover:bg-background hover:text-ink">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M5 5l10 10M15 5 5 15" />
          </svg>
        </button>
      </header>

      <CampaignSetup
        // A fresh form for each way to send: their names and secrets don't carry over.
        key={provider}
        provider={provider}
        businessId={businessId}
        data={campaignSetup}
        inDialog
        onCancel={close}
        onSaved={() => {
          router.refresh();
          close();
        }}
      />
    </dialog>
  );
}
