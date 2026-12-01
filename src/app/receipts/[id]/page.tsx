import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReceiptView } from "@/components/billing/ReceiptView";
import { requireDashboardAccess } from "@/lib/auth/session";
import type { Payment } from "@/lib/database.types";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_NAME } from "@/landing/content";

export const metadata: Metadata = { title: `Receipt · ${SITE_NAME}`, robots: { index: false } };

type PageProps = { params: Promise<{ id: string }> };

/** A paid payment's receipt, shown only to the business that paid. */
export default async function ReceiptPage({ params }: PageProps) {
  const session = await requireDashboardAccess();
  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  const supabase = createAdminClient();
  const { id } = await params;
  if (!business || !supabase || !/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data } = await supabase.from("payments").select("*").eq("id", id).eq("business_id", business.id).eq("status", "paid").maybeSingle();
  const payment = data as Payment | null;
  if (!payment?.paid_at) notFound();

  return <ReceiptView payment={{ ...payment, paid_at: payment.paid_at }} receivedFrom={{ name: business.name, email: session.email }} />;
}
