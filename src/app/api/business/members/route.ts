import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Removes a teammate from the business: ?id=<membership id>. Owners only. Their
 * login stays, so it keeps any other business it belongs to; it just can't open this one.
 */
export async function DELETE(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });

  const { data: member } = await supabase
    .from("business_members")
    .select("id, business_id, user_id, role")
    .eq("id", new URL(request.url).searchParams.get("id") ?? "")
    .maybeSingle();
  if (!member || !(await canManageBusiness(supabase, session, member.business_id))) {
    return NextResponse.json({ error: "Only the business owner can remove a teammate." }, { status: 403 });
  }
  if (member.user_id === session.userId) {
    return NextResponse.json({ error: "You can't remove yourself." }, { status: 400 });
  }
  if (member.role === "owner") {
    const { count } = await supabase
      .from("business_members")
      .select("id", { count: "exact", head: true })
      .eq("business_id", member.business_id)
      .eq("role", "owner");
    if ((count ?? 0) <= 1) return NextResponse.json({ error: "A business needs at least one owner." }, { status: 400 });
  }

  const { error } = await supabase.from("business_members").delete().eq("id", member.id);
  if (error) return NextResponse.json({ error: "Could not remove the teammate." }, { status: 500 });
  return NextResponse.json({ removed: member.id });
}
