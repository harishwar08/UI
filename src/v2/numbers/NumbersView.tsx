"use client";

import { PhoneOutgoing, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { useToast } from "../ui/Toast";
import { formatPhone } from "@/lib/format";
import type { KycView } from "@/lib/numbers/kyc";
import { Toggle } from "../deploy/kit/Field";
import { RowMenu } from "../deploy/kit/Menu";
import { Select } from "../deploy/kit/Select";
import { errorOf, send } from "../deploy/kit/send";
import { StatusPill, TableHead, TableRow } from "../deploy/kit/Table";
import { providerName, type DeployData, type NumberChoice } from "../deploy/kit/types";
import { ConnectProviderDialog, PickProviderDialog } from "./ConnectDialogs";
import { OptionCards, TELEPHONY } from "./OptionCards";
import { BuyDialog, KycDialog } from "./RentDialogs";

export type Sale = { rentLabel: string; kyc: KycView; email: string } | null;

const COLS = "minmax(0,1.2fr) minmax(0,0.9fr) minmax(0,1.2fr) 6.25rem 4.375rem 2.25rem";

/**
 * Phone numbers: "Take your agent live" with its two ways to get a number, and under it the
 * business's numbers, each with its agent, status and incoming-calls switch.
 */
export function NumbersView({ agents, numbers: initial, canManage, sale }: DeployData & { sale: Sale }) {
  const toast = useToast();
  const [numbers, setNumbers] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [telephony, setTelephony] = useState<(typeof TELEPHONY)[number] | null>(null);
  const [rentOpen, setRentOpen] = useState(false);
  const kyc: KycView = sale?.kyc ?? { status: "none", name: null, businessType: null, email: null };

  async function patch(n: NumberChoice, fields: { agentId?: string | null; incomingOn?: boolean }) {
    const answer = await send(`/api/phone-numbers/${n.id}`, "PATCH", fields);
    if (!answer.ok) return toast(errorOf(answer, "Couldn't update the number."), "error");
    setNumbers((all) => all.map((x) => (x.id === n.id ? { ...x, ...fields } : x)));
    toast("Changes saved");
  }

  async function remove(n: NumberChoice) {
    const answer = await send(`/api/phone-numbers/${n.id}`, "DELETE");
    if (!answer.ok) return toast(errorOf(answer, "Couldn't remove the number."), "error");
    setNumbers((all) => all.filter((x) => x.id !== n.id));
    toast(`${formatPhone(n.number)} removed`);
  }

  async function test(n: NumberChoice) {
    const answer = await send(`/api/phone-numbers/${n.id}/test`, "POST");
    toast(answer.ok ? "Calling your phone to test the number" : errorOf(answer, "Couldn't start the test call."), answer.ok ? "info" : "error");
  }

  return (
    <>
      <PageHeader title="" />
      <div className="mx-auto w-full max-w-[53.75rem] px-5 pb-16">
        <motion.h1 variants={rise} initial="hidden" animate="show" custom={0} className="pb-8 pt-4 text-center text-[1.875rem] font-normal tracking-[-0.02em]">
          Take your agent live
        </motion.h1>
        <OptionCards kyc={kyc} canBuy={Boolean(sale)} canManage={canManage} onRent={() => setRentOpen(true)} onConnect={() => setPicking(true)} />

        {numbers.length > 0 && (
          <motion.section variants={rise} initial="hidden" animate="show" custom={3} className="mt-12">
            <h2 className="mb-3 text-[0.9375rem] font-medium">Your numbers</h2>
            <TableHead cols={COLS}>
              <span>Number</span>
              <span>Provider</span>
              <span>Agent</span>
              <span>Status</span>
              <span>Inbound</span>
              <span />
            </TableHead>
            {numbers.map((n, i) => (
              <TableRow key={n.id} cols={COLS} index={i}>
                <span className="truncate font-medium tabular-nums">{formatPhone(n.number)}</span>
                <span className="truncate text-rf-ink-2">{providerName(n.provider)}</span>
                <Select value={n.agentId} placeholder="No agent" disabled={!canManage} options={agents.map((a) => ({ value: a.id, label: a.name }))} onChange={(agentId) => void patch(n, { agentId })} className="h-8" />
                <span>{n.status === "active" ? <StatusPill tone="good">Active</StatusPill> : n.status === "new" ? <StatusPill tone="warn">Not tested</StatusPill> : <StatusPill tone="muted">Paused</StatusPill>}</span>
                <Toggle on={n.incomingOn} disabled={!canManage} label="Answer incoming calls" onChange={(incomingOn) => void patch(n, { incomingOn })} />
                {canManage ? (
                  <RowMenu
                    items={[
                      { label: "Test call", icon: <PhoneOutgoing />, onSelect: () => void test(n) },
                      { label: "Remove", icon: <Trash2 />, danger: true, onSelect: () => void remove(n) },
                    ]}
                  />
                ) : (
                  <span />
                )}
              </TableRow>
            ))}
          </motion.section>
        )}
      </div>

      <PickProviderDialog
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(t) => {
          setPicking(false);
          window.setTimeout(() => setTelephony(t), 180);
        }}
      />
      <ConnectProviderDialog telephony={telephony} onClose={() => setTelephony(null)} agents={agents} onConnected={(n) => setNumbers((all) => [...all, n])} />
      {sale && kyc.status !== "verified" && <KycDialog open={rentOpen} onClose={() => setRentOpen(false)} kyc={kyc} email={sale.email} />}
      {sale && kyc.status === "verified" && <BuyDialog open={rentOpen} onClose={() => setRentOpen(false)} rentLabel={sale.rentLabel} onBought={(n) => setNumbers((all) => [...all, n])} />}
    </>
  );
}
