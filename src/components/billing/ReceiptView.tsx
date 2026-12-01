import Link from "next/link";

import { PrintButton } from "@/components/billing/PrintButton";
import { formatRupees } from "@/lib/billing/credits";
import type { Payment } from "@/lib/database.types";
import { ADDRESS, COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

const METHODS: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later", bank: "Bank transfer", cash: "Cash" };

type ReceiptPayment = Pick<Payment, "receipt_number" | "description" | "amount_paise" | "bonus_paise" | "method" | "razorpay_payment_id"> & {
  paid_at: string;
};

/**
 * A paid payment's receipt, outside the dashboard's frame so it prints cleanly. Not a tax
 * invoice: the business isn't registered for GST, and the receipt says so.
 */
export function ReceiptView({
  payment,
  receivedFrom,
  sample = false,
}: {
  payment: ReceiptPayment;
  receivedFrom: { name: string; email: string | null };
  sample?: boolean;
}) {
  const paidOn = new Date(payment.paid_at).toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const credits = (payment.amount_paise + payment.bonus_paise) / 100;
  // Paid to us directly and credited by hand (scripts/add-credits.ts): manual_ref_<UTR>, or manual_<random> without one.
  const direct = payment.razorpay_payment_id?.startsWith("manual_") ?? false;
  const reference = direct
    ? payment.razorpay_payment_id!.startsWith("manual_ref_")
      ? payment.razorpay_payment_id!.slice("manual_ref_".length)
      : null
    : payment.razorpay_payment_id;
  const method = METHODS[payment.method ?? ""] ?? (payment.method || "Online payment");

  return (
    <main className="min-h-full bg-background print:bg-white">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 md:py-16 print:py-0">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          {sample ? (
            <p className="text-sm text-muted">What a receipt looks like. The customer, amounts and reference are made up.</p>
          ) : (
            <Link href="/dashboard/usage" className="text-sm font-semibold text-accent hover:underline">
              ← Usage & credits
            </Link>
          )}
          <PrintButton />
        </div>

        <article className="mt-6 rounded-2xl border border-border bg-surface p-6 sm:p-8 print:mt-0 print:border-0 print:bg-white print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="text-sm text-muted">
              <p className="font-display text-xl font-semibold tracking-tight text-ink">{SITE_NAME}</p>
              <p>by {COMPANY_NAME}</p>
              <p>{ADDRESS}</p>
              <p>{CONTACT}</p>
            </div>
            <div className="ml-auto text-right">
              <h1 className="font-display text-2xl font-semibold text-ink">{sample ? "Sample receipt" : "Receipt"}</h1>
              <p className="text-sm text-muted">{payment.receipt_number}</p>
            </div>
          </header>

          <dl className="mt-8 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Received from</dt>
              <dd className="mt-1 text-ink">{receivedFrom.name}</dd>
              <dd className="text-muted">{receivedFrom.email}</dd>
            </div>
            <div className="sm:text-right">
              <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Paid on</dt>
              <dd className="mt-1 text-ink">{paidOn}</dd>
            </div>
          </dl>

          <table className="mt-8 w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-[0.1em] text-muted">
              <tr>
                <th className="py-2 font-semibold">Item</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="py-3 text-ink">
                  {payment.description}
                  <span className="block text-xs text-muted">
                    {(payment.amount_paise / 100).toLocaleString("en-IN")} call credits
                    {payment.bonus_paise
                      ? ` + ${(payment.bonus_paise / 100).toLocaleString("en-IN")} bonus credits, ${credits.toLocaleString("en-IN")} in all`
                      : ""}
                  </span>
                </td>
                <td className="py-3 text-right tabular-nums text-ink">{formatRupees(payment.amount_paise)}</td>
              </tr>
            </tbody>
            <tfoot className="border-t border-border">
              <tr>
                <td className="py-3 font-semibold text-ink">Total paid</td>
                <td className="py-3 text-right font-semibold tabular-nums text-ink">{formatRupees(payment.amount_paise)}</td>
              </tr>
            </tfoot>
          </table>

          <dl className="mt-6 space-y-1 text-sm">
            <div className="flex flex-wrap justify-between gap-x-4">
              <dt className="text-muted">Paid by</dt>
              <dd className="text-ink">{direct ? `${method}, paid to ${COMPANY_NAME}` : `${method} via Razorpay`}</dd>
            </div>
            {reference ? (
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-muted">Payment reference</dt>
                <dd className="font-mono text-xs text-ink">{reference}</dd>
              </div>
            ) : null}
          </dl>

          <p className="mt-8 border-t border-border pt-4 text-xs text-muted">
            This is a payment receipt, not a tax invoice. {COMPANY_NAME} is not registered for GST, so no GST was charged.
            Questions about this payment: {CONTACT}.
          </p>
        </article>
      </div>
    </main>
  );
}
