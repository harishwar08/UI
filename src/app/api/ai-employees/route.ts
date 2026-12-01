import { NextResponse } from "next/server";
import { canAccessBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** The AI employees of the caller's business (or ?businessId= of another they belong to). New ones are made in the Studio. */
export async function GET(request: Request) {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const businessIdParam = searchParams.get("businessId");

    const supabase = (await createClient()) || createAdminClient();
    const adminClient = createAdminClient();
    if (!supabase || !adminClient) {
      return NextResponse.json({ error: "Database not configured" }, { status: 500 });
    }

    const scope = await getAccessScope(adminClient, session);
    if (businessIdParam && !canAccessBusiness(scope, businessIdParam)) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    const businessId = businessIdParam || primaryBusinessId(scope);
    if (!businessId) return NextResponse.json({ employees: [] });

    const { data: employees, error } = await supabase
      .from("ai_employees")
      .select("*")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ employees: employees || [], businessId });
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
