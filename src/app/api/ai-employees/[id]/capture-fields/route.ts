import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveCaptureFields } from "@/lib/voice/save-capture-fields";

type RouteContext = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { id } = await params;
  const { data: employee } = await supabase
    .from("ai_employees")
    .select("id, business_id")
    .eq("id", id)
    .maybeSingle();

  // Same 404 for missing and not-yours, so other tenants' ids cannot be probed.
  if (!employee || !(await canManageBusiness(supabase, session, employee.business_id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const saved = await saveCaptureFields(supabase, employee.id, await request.json().catch(() => null));
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ fields: saved.fields, applied: saved.applied });
}
