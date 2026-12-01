"use client";

import { Plus, Send, Trash2, Webhook } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";

import type { DeliveryTarget } from "@/lib/database.types";
import { validateDestination } from "@/lib/delivery/destinations";

import { Button, IconButton } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { timeAgo } from "../ui/time";
import { cellClass, CopyButton, EmptyState, Field, inputClass, MotionRow, sendJson, StatusPill, Switch, TableCard } from "./parts";

type Props = { initial: DeliveryTarget[]; canManage: boolean };

function LastDelivery({ target }: { target: DeliveryTarget }) {
  if (!target.last_status || !target.last_sent_at) return <span className="text-rf-subtle">Nothing sent yet</span>;
  if (target.last_status === "sent") return <StatusPill tone="good">Sent {timeAgo(target.last_sent_at)}</StatusPill>;
  return (
    <span title={target.last_error ?? undefined}>
      <StatusPill tone="bad">Failed {timeAgo(target.last_sent_at)}</StatusPill>
    </span>
  );
}

/** Webhooks: every call's result POSTed as JSON to the owner's URL. Real: the delivery_targets API. */
export function WebhooksTab({ initial, canManage }: Props) {
  const toast = useToast();
  const [targets, setTargets] = useState(initial);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const replace = (next: DeliveryTarget) => setTargets((all) => all.map((t) => (t.id === next.id ? next : t)));

  async function run(id: string, work: () => Promise<void>) {
    setBusy(id);
    try {
      await work();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const invalid = validateDestination("webhook", url);
    if (invalid) return setError(invalid);
    setError("");
    await run("add", async () => {
      const { target } = await sendJson<{ target: DeliveryTarget }>("/api/delivery-targets", "POST", { kind: "webhook", destination: url.trim() });
      setTargets((all) => [...all, target]);
      setOpen(false);
      setUrl("");
      toast("Webhook added");
    });
  }

  const toggle = (target: DeliveryTarget) =>
    run(target.id, async () => {
      const { target: next } = await sendJson<{ target: DeliveryTarget }>(`/api/delivery-targets/${target.id}`, "PATCH", { enabled: !target.enabled });
      replace(next);
    });

  const test = (target: DeliveryTarget) =>
    run(target.id, async () => {
      const result = await sendJson<{ ok: boolean; error?: string }>(`/api/delivery-targets/${target.id}/test`, "POST");
      replace({ ...target, last_status: result.ok ? "sent" : "failed", last_error: result.error ?? null, last_sent_at: new Date().toISOString() });
      toast(result.ok ? "Test event delivered" : `Test failed: ${result.error ?? "no response"}`, result.ok ? "success" : "error");
    });

  const remove = (target: DeliveryTarget) =>
    run(target.id, async () => {
      await sendJson(`/api/delivery-targets/${target.id}`, "DELETE");
      setTargets((all) => all.filter((t) => t.id !== target.id));
      toast("Webhook deleted");
    });

  const dialog = (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Add webhook"
      description="We POST each call's summary, outcome and transcript as JSON, signed with a secret."
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="add-webhook" disabled={!url.trim() || busy === "add"}>
            {busy === "add" ? "Adding…" : "Add webhook"}
          </Button>
        </>
      }
    >
      <form id="add-webhook" onSubmit={add}>
        <Field label="Endpoint URL" hint={error ? <span className="text-rf-bad">{error}</span> : "HTTPS, reachable from the internet. Zapier, Make and most CRMs give you one."}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" placeholder="https://your-crm.example.com/hooks/calls" className={inputClass} />
        </Field>
      </form>
    </Dialog>
  );

  const hooks = targets.filter((t) => t.kind === "webhook");
  const addButton = canManage && (
    <Button size={hooks.length ? "md" : "lg"} icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
      Add webhook
    </Button>
  );

  if (hooks.length === 0) {
    return (
      <>
        <EmptyState
          icon={Webhook}
          title="Send call results to your systems"
          body={canManage ? "Add a webhook and every finished call is posted to your URL as JSON." : "Only the business owner can add webhooks."}
          actions={addButton}
        />
        {dialog}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">{addButton}</div>
      <TableCard head={["Endpoint", "Signing secret", "Last delivery", "Enabled", ""]}>
        <AnimatePresence initial={false}>
          {hooks.map((target) => (
            <MotionRow key={target.id}>
              <td className={`${cellClass} max-w-[17.5rem]`}>
                <p className="truncate font-mono text-[0.75rem] text-rf-ink">{target.destination}</p>
              </td>
              <td className={cellClass}>
                {target.secret ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[0.75rem] text-rf-ink-2">
                    {`${target.secret.slice(0, 6)}••••••`}
                    <CopyButton value={target.secret} label="Copy signing secret" />
                  </span>
                ) : (
                  <span className="text-rf-subtle">Owner only</span>
                )}
              </td>
              <td className={cellClass}>
                <LastDelivery target={target} />
              </td>
              <td className={cellClass}>
                <Switch checked={target.enabled} onChange={() => toggle(target)} disabled={!canManage || busy === target.id} label="Enabled" />
              </td>
              <td className={`${cellClass} w-24 whitespace-nowrap text-right`}>
                {canManage && (
                  <>
                    <IconButton label="Send a test event" onClick={() => test(target)} disabled={busy === target.id} className="size-7">
                      <Send className="size-3.5" />
                    </IconButton>
                    <IconButton label="Delete webhook" onClick={() => remove(target)} disabled={busy === target.id} className="size-7 hover:text-rf-bad">
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </>
                )}
              </td>
            </MotionRow>
          ))}
        </AnimatePresence>
      </TableCard>
      {dialog}
    </div>
  );
}
