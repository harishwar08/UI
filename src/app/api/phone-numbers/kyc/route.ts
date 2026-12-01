import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { kycView, readAccount, refreshKyc, startKyc } from "@/lib/numbers/kyc";
import { publicBaseUrl, requestOrigin } from "@/lib/public-url";

/** GET: where the business's KYC for buying numbers stands, asked of Vobiz again while it's unfinished. */
export async function GET() {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const row = await readAccount(owner.supabase, owner.businessId);
  return NextResponse.json({ kyc: kycView(row ? await refreshKyc(owner.supabase, row, true) : null) });
}

/** POST { businessType, email }: a link to Vobiz's KYC page, which sends the owner back to Phone numbers. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the business type and email." }, { status: 400 });
  // Vobiz can't reach a local address, so the webhook only goes to the public site.
  const base = await publicBaseUrl();
  const started = await startKyc(owner.supabase, owner, body as Record<string, unknown>, requestOrigin(request), base.startsWith("https://") ? base : null);
  return started.ok ? NextResponse.json({ url: started.url }) : NextResponse.json({ error: started.error }, { status: started.status });
}
