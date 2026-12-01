"use client";

import { CircleDot, KeyRound, Webhook } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import type { DeliveryTarget } from "@/lib/database.types";

import { ease } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { PillTabs } from "../ui/PillTabs";
import { ApiKeysTab } from "./ApiKeysTab";
import { CopyButton } from "./parts";
import { SecretsTab } from "./SecretsTab";
import type { SettingsTab } from "./tabs";
import { WebhooksTab } from "./WebhooksTab";

export type SettingsData = {
  tab: SettingsTab;
  workspaceId: string | null;
  orgId: string;
  ownerName: string;
  canManage: boolean;
  webhooks: DeliveryTarget[];
};

const label = (node: ReactNode, text: string) => (
  <span className="inline-flex items-center gap-1.5">
    {node}
    {text}
  </span>
);

// The reference's tabs: API Key · Secrets · Webhooks.
const TABS = [
  { value: "api-key" as const, label: label(<KeyRound className="size-3.5" />, "API Key") },
  { value: "secrets" as const, label: label(<CircleDot className="size-3.5" />, "Secrets") },
  { value: "webhooks" as const, label: label(<Webhook className="size-3.5" />, "Webhooks") },
];

function IdChip({ name, value }: { name: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {name}: {value}
      <CopyButton value={value} label={`Copy ${name.toLowerCase()} id`} />
    </span>
  );
}

/** Settings: grey pill tabs whose white pill slides across, the workspace and org ids, then the open tab. */
export function SettingsView({ data }: { data: SettingsData }) {
  const [tab, setTab] = useState<SettingsTab>(data.tab);

  function pick(next: SettingsTab) {
    setTab(next);
    // Kept in the URL so a reload opens the same tab, without a server round trip.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

  const panels: Record<SettingsTab, ReactNode> = {
    "api-key": <ApiKeysTab owner={data.ownerName} />,
    secrets: <SecretsTab />,
    webhooks: <WebhooksTab initial={data.webhooks} canManage={data.canManage} />,
  };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="px-5 pb-16 pt-4 md:px-6">
        <PillTabs tabs={TABS} value={tab} onChange={pick} framed className="bg-rf-pill/70 p-1 [&>button]:h-8 [&>button]:px-3 [&>button]:text-[0.8438rem]" />

        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7813rem] text-rf-ink">
          {data.workspaceId && (
            <>
              <IdChip name="Workspace" value={data.workspaceId} />
              <span aria-hidden className="size-1 rounded-full bg-rf-ink" />
            </>
          )}
          <IdChip name="Org" value={data.orgId} />
        </p>

        <div className="mt-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={ease.fast}>
              {panels[tab]}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </>
  );
}
