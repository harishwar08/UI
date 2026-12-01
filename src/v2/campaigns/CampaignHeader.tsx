"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "../shell/PageHeader";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { RowMenu } from "../deploy/kit/Menu";
import { errorOf, send } from "../deploy/kit/send";
import { CampaignStatus } from "./CampaignStatus";

type Status = "draft" | "running" | "paused" | "completed";

const ACTION: Record<Status, { action: "start" | "pause" | "resume"; label: string } | null> = {
  draft: { action: "start", label: "Start calling" },
  running: { action: "pause", label: "Pause" },
  paused: { action: "resume", label: "Resume" },
  completed: null,
};

/** The campaign's top bar: the trail back to the list, its status, and start, pause or resume. */
export function CampaignHeader({ id, name, status, canManage }: { id: string; name: string; status: Status; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const next = ACTION[status];

  async function run(action: "start" | "pause" | "resume") {
    setBusy(true);
    const answer = await send(`/api/campaigns/${id}`, "PATCH", { action });
    setBusy(false);
    if (!answer.ok) return toast(errorOf(answer, "Something went wrong."), "error");
    toast(action === "pause" ? "Campaign paused" : "Campaign is calling");
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    const answer = await send(`/api/campaigns/${id}`, "DELETE");
    if (!answer.ok) {
      setBusy(false);
      return toast(errorOf(answer, "Couldn't delete the campaign."), "error");
    }
    toast("Campaign deleted");
    router.push("/dashboard/campaigns");
  }

  return (
    <PageHeader
      crumbs={[{ label: "Outbound campaigns", href: "/dashboard/campaigns" }, { label: name }]}
      actions={
        <>
          <CampaignStatus status={status} />
          {canManage && next && (
            <Button disabled={busy} onClick={() => void run(next.action)} icon={next.action === "pause" ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} variant={next.action === "pause" ? "secondary" : "primary"}>
              {next.label}
            </Button>
          )}
          {canManage && status !== "running" && <RowMenu items={[{ label: "Delete campaign", icon: <Trash2 />, danger: true, onSelect: () => void remove() }]} />}
        </>
      }
    />
  );
}
