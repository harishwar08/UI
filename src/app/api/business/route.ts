import { NextResponse } from "next/server";
import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { readBusinessUpdate } from "@/lib/settings/business";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });
    }

    const businessId = primaryBusinessId(await getAccessScope(supabase, session));

    let business = null;
    if (businessId) {
      const { data } = await supabase
        .from("businesses")
        .select("*")
        .eq("id", businessId)
        .single();
      business = data;
    }

    return NextResponse.json({ business });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message || "Failed to fetch business" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { businessId } = body;
    const fields = readBusinessUpdate(body ?? {});
    if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });
    }

    const targetId = businessId || primaryBusinessId(await getAccessScope(supabase, session));
    // Edits an existing business only (name, contact, address, GST, the Business Information details). A new account makes its business
    // in onboarding (POST /api/onboarding).
    if (!targetId || !(await canManageBusiness(supabase, session, targetId))) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    const { data: updated, error } = await supabase
      .from("businesses")
      .update(fields.update)
      .eq("id", targetId)
      .select("*")
      .single();

    // PGRST204: a column it sets (address and GST, phase 26; the Business Information details, phase 54) isn't in this database yet.
    if (error?.code === "PGRST204") {
      return NextResponse.json({ error: "Some of these details need a database update first. Ask the platform team." }, { status: 400 });
    }
    if (error) throw error;
    return NextResponse.json({ success: true, business: updated });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message || "Failed to update business" }, { status: 500 });
  }
}
