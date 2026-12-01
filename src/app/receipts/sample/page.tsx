import type { Metadata } from "next";

import { ReceiptView } from "@/components/billing/ReceiptView";
import { SITE_NAME } from "@/landing/content";

export const metadata: Metadata = { title: `Sample receipt · ${SITE_NAME}`, robots: { index: false } };

/** What every buyer gets after paying, with made-up details: for payment reviewers and the curious. */
export default function SampleReceiptPage() {
  return (
    <ReceiptView
      sample
      payment={{
        receipt_number: "RF-000001",
        description: "Credits top-up",
        amount_paise: 1000 * 100,
        bonus_paise: 0,
        method: "upi",
        razorpay_payment_id: "pay_SAMPLE00000000",
        paid_at: "2026-10-24T11:30:00+05:30",
      }}
      receivedFrom={{ name: "Sample Realty", email: "owner@example.com" }}
    />
  );
}
