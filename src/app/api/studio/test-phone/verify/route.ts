import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { maskedPhone, readTestPhone, verifyPhoneCode } from "@/lib/studio/test-phone";
import { createAdminClient } from "@/lib/supabase/admin";

/** POST { code }: the code read out on the call; a right one makes the number the login's test-call number. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const body = await request.json().catch(() => null);
  const checked = await verifyPhoneCode(supabase, session.userId, typeof body?.code === "string" ? body.code : "");
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });
  const phone = await readTestPhone(supabase, session.userId);
  return NextResponse.json({ phone: phone ? maskedPhone(phone.phone) : null, verified: true });
}
