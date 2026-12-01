"use client";

import { ArrowRight, Check, Phone, PlugZap, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { rise } from "../motion";
import { Button } from "../ui/Button";
import type { KycView } from "@/lib/numbers/kyc";

/** The seven chips under "Bring your own telephony", and the provider each one connects through. */
export const TELEPHONY: { name: string; provider: string; dot: string }[] = [
  { name: "Exotel", provider: "exotel", dot: "bg-[#2b2b2b]" },
  { name: "Smartflo", provider: "other", dot: "bg-[#8a8a8a]" },
  { name: "Pulse", provider: "other", dot: "bg-[#3a3a3a]" },
  { name: "InTalk", provider: "other", dot: "bg-[#e06666]" },
  { name: "Vobiz", provider: "vobiz", dot: "bg-[#e0452b]" },
  { name: "Twilio", provider: "other", dot: "bg-[#e0283b]" },
  { name: "Plivo", provider: "plivo", dot: "bg-[#1b1b1b]" },
];

function Mark({ icon: Icon, tint }: { icon: LucideIcon; tint: string }) {
  return (
    <span className={`grid size-12 place-items-center rounded-xl ${tint}`}>
      <Icon className="size-6" strokeWidth={1.7} />
    </span>
  );
}

function Checks({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 space-y-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-2.5 text-[0.8438rem] text-rf-ink-2">
          <Check className="size-3.5 text-rf-good" strokeWidth={2.4} />
          {item}
        </li>
      ))}
    </ul>
  );
}

function OptionCard({ index, children, footer }: { index: number; children: ReactNode; footer: ReactNode }) {
  return (
    <motion.div variants={rise} initial="hidden" animate="show" custom={index} className="flex min-h-[25rem] flex-col rounded-2xl border border-rf-line bg-rf-card p-5 transition-shadow duration-200 hover:shadow-[0_10px_30px_-18px_rgb(17_17_17/0.25)]">
      <div className="flex-1">{children}</div>
      <div className="mt-6 flex items-center justify-between gap-3">{footer}</div>
    </motion.div>
  );
}

const KYC_COPY: Record<KycView["status"], { badge: string | null; text: string; action: string }> = {
  none: { badge: null, text: "Verify your business once, then buy numbers billed through your credits.", action: "Start KYC" },
  pending: { badge: "KYC in progress", text: "Pick up where you left off and finish verification to buy numbers.", action: "Resume KYC" },
  failed: { badge: "KYC failed", text: "Verification didn't go through. Check your details and try again.", action: "Retry KYC" },
  verified: { badge: "Verified", text: "Your business is verified. Pick a number and go live in minutes.", action: "Buy number" },
};

/** "Take your agent live": rent a number from RepeatFree, or bring the telephony you already have. */
export function OptionCards({ kyc, canBuy, canManage, onRent, onConnect }: { kyc: KycView; canBuy: boolean; canManage: boolean; onRent: () => void; onConnect: () => void }) {
  const copy = KYC_COPY[kyc.status];
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <OptionCard
        index={1}
        footer={
          <>
            <Button size="lg" onClick={onRent} disabled={!canManage || !canBuy} iconRight={<ArrowRight className="size-3.5" />}>
              {copy.action}
            </Button>
            <span className="text-[0.7188rem] text-rf-subtle">Powered by Vobiz</span>
          </>
        }
      >
        <Mark icon={Phone} tint="bg-rf-brand-soft text-rf-brand" />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <h2 className="text-[1.0625rem] font-medium">Rent from RepeatFree</h2>
          {copy.badge && <span className={`rounded-full px-2 py-0.5 text-[0.7188rem] font-medium ${kyc.status === "verified" ? "bg-rf-good-soft text-rf-good" : kyc.status === "failed" ? "bg-rf-bad-soft text-rf-bad" : "bg-rf-good-soft text-rf-good"}`}>{copy.badge}</span>}
        </div>
        <p className="mt-1.5 text-[0.8438rem] text-rf-muted">{canBuy ? copy.text : "Buying numbers here is coming soon. Connect a number you already have meanwhile."}</p>
        <Checks items={["Add or release numbers anytime", "Buy numbers directly, billed through RepeatFree Credits", "Set up fully managed telephony infra in 2 minutes"]} />
        <p className="mt-5 text-[0.7813rem] text-rf-muted">
          Usage-based pricing ·{" "}
          <Link href="/dashboard/pricing" className="underline underline-offset-2 hover:text-rf-ink">
            View details
          </Link>
        </p>
      </OptionCard>
      <OptionCard
        index={2}
        footer={
          <Button size="lg" variant="outline" onClick={onConnect} disabled={!canManage} iconRight={<ArrowRight className="size-3.5" />}>
            Connect
          </Button>
        }
      >
        <Mark icon={PlugZap} tint="bg-rf-good-soft text-rf-good" />
        <h2 className="mt-5 text-[1.0625rem] font-medium">Bring your own telephony</h2>
        <p className="mt-1.5 text-[0.8438rem] text-rf-muted">Connect a telephony provider you already use and import your phone numbers.</p>
        <Checks items={["Works with 7 leading providers", "Integrate your existing telephony instantly", "Keep your current numbers and rates"]} />
        <div className="mt-5 flex flex-wrap gap-1.5">
          {TELEPHONY.map((t) => (
            <span key={t.name} className="inline-flex items-center gap-1.5 rounded-full border border-rf-line px-2.5 py-1 text-[0.75rem] text-rf-ink-2">
              <span className={`size-2 rounded-full ${t.dot}`} />
              {t.name}
            </span>
          ))}
        </div>
      </OptionCard>
    </div>
  );
}
