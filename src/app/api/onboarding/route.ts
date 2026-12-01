import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { createOwnBusiness, readOnboarding } from "@/lib/onboarding";
import { createAdminClient } from "@/lib/supabase/admin";

/** POST { businessName, businessType?, phone?, fullName?, userType?, userTypeOther? }: makes the signed-in account's business. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const read = readOnboarding(await request.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });

  const result = await createOwnBusiness(supabase, { userId: session.userId, email: session.email }, read.input);
  return result.ok ? NextResponse.json(result, { status: result.created ? 201 : 200 }) : NextResponse.json({ error: result.error }, { status: 500 });
}
