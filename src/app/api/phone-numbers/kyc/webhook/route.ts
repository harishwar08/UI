import { NextResponse } from "next/server";

import { kycWebhook } from "@/lib/numbers/kyc";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST from Vobiz when a business's KYC moves on. Nothing in it is trusted: it only names the
 * sub-account, whose KYC is then read from Vobiz itself (lib/numbers/kyc.ts), at most every 20 s.
 */
export async function POST(request: Request) {
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const body = await request.json().catch(() => null);
  const known = await kycWebhook(supabase, body);
  return NextResponse.json({ ok: true, known });
}
