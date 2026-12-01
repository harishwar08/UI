import { NextResponse } from "next/server";

import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { formatE164PhoneNumber } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";

/** The owner's business and an admin client, or the response to send instead. */
async function ownerBusiness() {
  const session = await getSessionContext();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Service unavailable" }, { status: 503 }) };

  const businessId = primaryBusinessId(await getAccessScope(supabase, session));
  if (!businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return { error: NextResponse.json({ error: "Only the business owner can change this." }, { status: 403 }) };
  }
  return { supabase, businessId };
}

/** The business's do-not-call list, newest first. */
export async function GET() {
  const target = await ownerBusiness();
  if ("error" in target) return target.error;
  const { data, error } = await target.supabase
    .from("do_not_call")
    .select("phone, reason, created_at")
    .eq("business_id", target.businessId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return NextResponse.json({ error: "Could not load the list." }, { status: 500 });
  return NextResponse.json({ numbers: data ?? [] });
}

/**
 * Takes a number off the list: ?phone=<E.164>. Campaigns that already skipped it keep it
 * skipped, and dropped callbacks stay dropped; new campaigns and leads can call it again.
 */
export async function DELETE(request: Request) {
  const target = await ownerBusiness();
  if ("error" in target) return target.error;
  const phone = new URL(request.url).searchParams.get("phone") ?? "";
  const { error } = await target.supabase.from("do_not_call").delete().eq("business_id", target.businessId).eq("phone", phone);
  if (error) return NextResponse.json({ error: "Could not remove the number." }, { status: 500 });
  return NextResponse.json({ unblocked: phone });
}

/** Blocks a number from every call the owner's business places: campaigns, callbacks and new leads. */
export async function POST(request: Request) {
  const target = await ownerBusiness();
  if ("error" in target) return target.error;
  const { supabase, businessId } = target;

  const body = await request.json().catch(() => null);
  const phone = formatE164PhoneNumber(String(body?.phone ?? ""));
  if (!/^\+\d{8,15}$/.test(phone)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });

  await supabase.from("do_not_call").upsert(
    { business_id: businessId, phone, reason: typeof body?.reason === "string" ? body.reason.slice(0, 200) : null },
    { onConflict: "business_id,phone" }
  );
  // Pull it from queues and drop its callbacks right away; a call already ringing is left to finish.
  await supabase
    .from("campaign_contacts")
    .update({ status: "do_not_call" })
    .eq("business_id", businessId)
    .eq("phone", phone)
    .eq("status", "queued");
  await supabase
    .from("leads")
    .update({ callback_status: null })
    .eq("business_id", businessId)
    .eq("phone", phone)
    .eq("callback_status", "scheduled");

  return NextResponse.json({ blocked: phone });
}
