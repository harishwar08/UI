"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { TierBadge } from "@/components/billing/TierBadge";
import { refreshTopBar } from "@/components/shell/useTopBarPart";
import {
  BLOCK_SECONDS,
  CUSTOM_MAX_RUPEES,
  CUSTOM_MIN_RUPEES,
  CUSTOM_SUGGESTIONS,
  PLANS,
  PLANS_ON_SALE,
  VOICE_PRICES,
  VOICE_TIERS,
  minutesAt,
  minutesRange,
  planCredits,
  rateLabel,
  readCustomAmount,
  type Plan,
  type VoiceTierId,
} from "@/lib/billing/plans";
import { tierVoices } from "@/lib/studio/voices";
import { CONTACT } from "@/landing/content";

type CheckoutStart = {
  key: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: Record<string, string>;
};

type CheckoutSuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

type RazorpayCheckout = { open: () => void; on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let checkoutScript: Promise<boolean> | null = null;

/** Razorpay's Checkout, loaded the first time someone pays. A failed load can be tried again. */
function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  checkoutScript ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      script.remove();
      checkoutScript = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return checkoutScript;
}

async function post(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: { error: "Couldn't reach the server. Check your internet and try again." } };
  }
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// Cheapest first, as the prices are quoted, each with what this many rupees buys in it.
const TIERS: VoiceTierId[] = ["natural", "natural_pro"];
const EXAMPLE_RUPEES = 1000;

/** "about 163 minutes with a Natural voice, 144 with Natural Pro". */
const minutesByVoice = (credits: number) =>
  `about ${minutesAt(credits, VOICE_TIERS.natural.ratePaise).toLocaleString("en-IN")} minutes with a ${VOICE_TIERS.natural.name} voice, ${minutesAt(credits, VOICE_TIERS.natural_pro.ratePaise).toLocaleString("en-IN")} with ${VOICE_TIERS.natural_pro.name}`;

type Notice = { tone: "done" | "error"; text: string; receiptId?: string };

/**
 * Buying credits: any amount from ₹49 to ₹5,000, under what a minute costs in each voice; or, while
 * PLANS_ON_SALE, one of the three plans. Razorpay's Checkout takes the payment; the server checks it
 * with Razorpay before adding credits.
 */
export function BuyCredits({ paymentsReady, currentPlan }: { paymentsReady: boolean; currentPlan: Plan["id"] | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);

  const customAmount = custom.trim() ? readCustomAmount(custom) : null;

  async function pay(key: string, choice: { plan: Plan["id"] } | { rupees: number }) {
    setBusy(key);
    setNotice(null);
    const order = await post("/api/billing/orders", choice);
    if (!order.ok || typeof order.data?.orderId !== "string") {
      setBusy(null);
      return setNotice({ tone: "error", text: String(order.data?.error ?? "Couldn't start the payment. Try again.") });
    }
    const start = order.data as unknown as CheckoutStart;

    if (!(await loadCheckout()) || !window.Razorpay) {
      setBusy(null);
      return setNotice({ tone: "error", text: "Couldn't open the payment window. Check your internet and try again." });
    }

    const checkout = new window.Razorpay({
      key: start.key,
      order_id: start.orderId,
      amount: start.amount,
      currency: start.currency,
      name: start.name,
      description: start.description,
      prefill: start.prefill,
      theme: { color: "#1d4fd8" },
      modal: { ondismiss: () => setBusy(null), confirm_close: true },
      handler: async (success: CheckoutSuccess) => {
        setBusy("confirming");
        const confirmed = await post("/api/billing/confirm", {
          orderId: success.razorpay_order_id,
          paymentId: success.razorpay_payment_id,
          signature: success.razorpay_signature,
        });
        setBusy(null);
        if (!confirmed.ok) {
          // The webhook, or the page asking Razorpay on reload, still credits a payment that went
          // through; this only says it's on its way.
          router.refresh();
          return setNotice({ tone: "error", text: String(confirmed.data?.error ?? "We couldn't confirm the payment yet. If money left your account, the credits will follow shortly.") });
        }
        const credits = Number(confirmed.data?.credits ?? 0);
        setNotice({
          tone: "done",
          text: `Payment received. ${credits.toLocaleString("en-IN")} credits added.`,
          receiptId: typeof confirmed.data?.id === "string" ? confirmed.data.id : undefined,
        });
        setCustom("");
        router.refresh();
        refreshTopBar();
      },
    });
    checkout.on("payment.failed", (response) => {
      const reason = (response.error?.description ?? "try again or use another method").replace(/\.+$/, "");
      setNotice({ tone: "error", text: `The payment didn't go through: ${reason}.` });
    });
    checkout.open();
  }

  const disabled = busy !== null || !paymentsReady;

  return (
    <div className="space-y-6">
      {!paymentsReady ? (
        <p className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-muted">
          Online payments open soon. To add credits now, pick {PLANS_ON_SALE ? "a plan or " : ""}an amount below and pay
          us by UPI or bank transfer: email{" "}
          <a href={`mailto:${CONTACT}`} className="font-semibold text-accent underline">
            {CONTACT}
          </a>
          , and we&apos;ll add the credits to your account with a receipt.
        </p>
      ) : null}

      {PLANS_ON_SALE ? (
        <div className="grid gap-3 md:grid-cols-3">
          {PLANS.map((plan) => {
            const credits = planCredits(plan);
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-2xl border bg-surface p-5 ${plan.recommended ? "border-accent shadow-sm" : "border-border"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{plan.name}</h3>
                  {currentPlan === plan.id ? (
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted">Your plan</span>
                  ) : plan.recommended ? (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">Recommended</span>
                  ) : null}
                </div>
                <p className="mt-3 font-display text-3xl font-semibold text-ink">{rupees(plan.priceRupees)}</p>
                <ul className="mt-3 flex-1 space-y-1.5 text-sm text-foreground">
                  <li>
                    <span className="font-semibold text-ink">{credits.toLocaleString("en-IN")} credits</span>
                    {plan.bonusCredits ? <span className="text-muted"> ({plan.bonusCredits.toLocaleString("en-IN")} free)</span> : null}
                  </li>
                  <li>About {minutesRange(credits)} minutes of talk</li>
                  <li>
                    {plan.callsAtOnce} {plan.callsAtOnce === 1 ? "call" : "calls"} at once
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => pay(plan.id, { plan: plan.id })}
                  disabled={disabled}
                  className={`mt-5 w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                    plan.recommended ? "bg-accent text-white hover:bg-accent/90" : "border border-border bg-surface text-ink hover:border-accent"
                  }`}
                >
                  {busy === plan.id ? "Opening…" : `Buy ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div>
          <p className="text-sm text-muted">
            A minute of talk costs what your agent&apos;s voice costs, billed in {BLOCK_SECONDS}-second blocks.
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {TIERS.map((tier) => (
              <div key={tier} className="flex flex-col rounded-2xl border border-border bg-surface p-5">
                <TierBadge tier={tier} />
                <p className="mt-3 font-display text-3xl font-semibold text-ink">
                  {rateLabel(VOICE_TIERS[tier].ratePaise)}
                  <span className="font-sans text-base font-medium text-muted"> a minute</span>
                </p>
                <p className="mt-3 flex-1 text-sm text-foreground">{tierVoices(tier)}.</p>
                <p className="mt-3 text-sm text-muted">
                  {rupees(EXAMPLE_RUPEES)} buys about {minutesAt(EXAMPLE_RUPEES, VOICE_TIERS[tier].ratePaise).toLocaleString("en-IN")} minutes.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-surface p-5">
        <h3 className="text-sm font-semibold text-ink">{PLANS_ON_SALE ? "Or add any amount" : "Add credits"}</h3>
        <p className="mt-1 text-sm text-muted">
          {rupees(CUSTOM_MIN_RUPEES)} to {rupees(CUSTOM_MAX_RUPEES)}. One credit for every rupee{PLANS_ON_SALE ? ", no plan needed" : ""}.
        </p>
        <form
          className="mt-4 flex flex-wrap items-start gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (customAmount && "rupees" in customAmount) pay("custom", { rupees: customAmount.rupees });
          }}
        >
          <label className="flex items-center rounded-lg border border-border bg-background px-3 focus-within:border-accent">
            <span className="text-sm text-muted">₹</span>
            <input
              inputMode="numeric"
              aria-label="Amount in rupees"
              placeholder="250"
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
              className="w-28 bg-transparent px-2 py-2 text-sm text-ink outline-hidden"
            />
          </label>
          <button
            type="submit"
            disabled={disabled || !customAmount || "error" in customAmount}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-50"
          >
            {busy === "custom" ? "Opening…" : customAmount && "rupees" in customAmount ? `Pay ${rupees(customAmount.rupees)}` : "Pay"}
          </button>
          <div className="flex flex-wrap gap-2">
            {CUSTOM_SUGGESTIONS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => setCustom(String(amount))}
                className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent"
              >
                {rupees(amount)}
              </button>
            ))}
          </div>
        </form>
        <p className={`mt-2 text-xs ${customAmount && "error" in customAmount ? "text-red-700 dark:text-red-300" : "text-muted"}`}>
          {customAmount
            ? "error" in customAmount
              ? customAmount.error
              : `${customAmount.rupees.toLocaleString("en-IN")} credits: ${minutesByVoice(customAmount.rupees)}.`
            : PLANS_ON_SALE
              ? `Talk costs ${VOICE_PRICES}, billed in ${BLOCK_SECONDS}-second blocks.`
              : "Pick or type an amount to see the minutes it buys."}
        </p>
      </div>

      {busy === "confirming" ? <p className="text-sm text-muted">Confirming your payment…</p> : null}
      {notice ? (
        <p
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "done" ? "border-accent/40 bg-accent-soft text-ink" : "border-danger/40 bg-danger/5 text-red-700 dark:text-red-300"
          }`}
        >
          {notice.text}
          {notice.receiptId ? (
            <>
              {" "}
              <Link href={`/receipts/${notice.receiptId}`} className="font-semibold underline">
                View receipt
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <p className="text-xs text-muted">
        Paid securely through Razorpay by UPI, card, net banking or wallet. Prices include all charges; no GST is added. See our{" "}
        <Link href="/refunds" className="underline">
          refund policy
        </Link>
        .
      </p>
    </div>
  );
}
