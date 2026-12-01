"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { CUSTOM_MAX_RUPEES, CUSTOM_MIN_RUPEES, CUSTOM_SUGGESTIONS, minutesAt, readCustomAmount, VOICE_TIERS } from "@/lib/billing/plans";
import { CONTACT } from "@/landing/content";

import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { buyCredits } from "./checkout";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Add credits: any amount from ₹49 to ₹5,000, paid through Razorpay. Real: /api/billing/orders + /confirm. */
export function RechargeDialog({ open, onClose, paymentsReady }: { open: boolean; onClose: () => void; paymentsReady: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const parsed = amount.trim() ? readCustomAmount(amount) : null;
  const valid = parsed && "rupees" in parsed ? parsed.rupees : null;

  async function pay() {
    if (!valid) return;
    setBusy(true);
    const result = await buyCredits(valid);
    setBusy(false);
    if (result.status === "closed") return;
    if (result.status === "failed") return toast(result.message, "error");
    router.refresh();
    if (result.status === "pending") return toast(result.message, "info");
    toast(`Payment received. ${result.credits.toLocaleString("en-IN")} credits added.`);
    setAmount("");
    onClose();
  }

  const hint = parsed
    ? "error" in parsed
      ? parsed.error
      : `${parsed.rupees.toLocaleString("en-IN")} credits: about ${minutesAt(parsed.rupees, VOICE_TIERS.natural.ratePaise).toLocaleString("en-IN")} min with a ${VOICE_TIERS.natural.name} voice, ${minutesAt(parsed.rupees, VOICE_TIERS.natural_pro.ratePaise).toLocaleString("en-IN")} with ${VOICE_TIERS.natural_pro.name}.`
    : `${rupees(CUSTOM_MIN_RUPEES)} to ${rupees(CUSTOM_MAX_RUPEES)}. One credit for every rupee; credits never expire.`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add credits"
      description="Paid securely through Razorpay by UPI, card, net banking or wallet."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={pay} disabled={!valid || busy || !paymentsReady}>
            {busy ? "Opening…" : valid ? `Pay ${rupees(valid)}` : "Pay"}
          </Button>
        </>
      }
    >
      {!paymentsReady && (
        <p className="mb-3 rounded-lg bg-rf-warn-soft px-3 py-2 text-[0.7813rem] text-rf-warn">
          Online payments open soon. To add credits now, email <a className="font-medium underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> and pay by UPI or bank transfer.
        </p>
      )}
      <label className="flex h-11 items-center gap-1 rounded-xl border border-rf-line bg-rf-card px-3.5 focus-within:border-rf-line-strong focus-within:ring-2 focus-within:ring-rf-brand/15">
        <span className="text-[1.125rem] text-rf-muted">₹</span>
        <input
          inputMode="numeric"
          aria-label="Amount in rupees"
          placeholder="500"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
          className="min-w-0 flex-1 bg-transparent text-[1.125rem] font-medium text-rf-ink outline-none placeholder:text-rf-subtle"
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        {CUSTOM_SUGGESTIONS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAmount(String(n))}
            className={cn(
              "h-7 rounded-full border px-3 text-[0.7813rem] font-medium transition-colors",
              valid === n ? "border-rf-brand bg-rf-brand-soft text-rf-brand" : "border-rf-line text-rf-ink-2 hover:bg-rf-tile",
            )}
          >
            {rupees(n)}
          </button>
        ))}
      </div>
      <p className={cn("mt-3 text-[0.75rem]", parsed && "error" in parsed ? "text-rf-bad" : "text-rf-muted")}>{hint}</p>
    </Dialog>
  );
}
