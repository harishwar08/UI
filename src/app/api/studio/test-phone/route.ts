import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { lastTestCallNumber, maskedPhone, readTestPhone, sendPhoneCode } from "@/lib/studio/test-phone";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * GET: this login's checked number, hidden but for its last digits, and whether it's checked; and,
 * in full, the number the Studio's test calls last rang (else the checked one), to ring again.
 */
export async function GET() {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const [phone, last] = await Promise.all([readTestPhone(supabase, session.userId), lastTestCallNumber(supabase, session.userId)]);
  return NextResponse.json({ phone: phone ? maskedPhone(phone.phone) : null, verified: phone?.verified ?? false, lastNumber: last ?? phone?.phone ?? null });
}

/** POST { phone }: rings the number and reads out a 6-digit code that checks it's theirs. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  if (!business || !(await canManageBusiness(supabase, session, business.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const sent = await sendPhoneCode(supabase, { userId: session.userId, businessId: business.id }, typeof body?.phone === "string" ? body.phone : "");
  return sent.ok ? NextResponse.json({ sent: true }) : NextResponse.json({ error: sent.error }, { status: sent.status });
}
