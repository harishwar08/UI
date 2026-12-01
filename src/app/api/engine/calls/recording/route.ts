import { NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { recordingPath, RECORDINGS_BUCKET } from "@/lib/engine/recordings";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A signed link the worker uploads a finished call's recording to, straight into storage: a
 * recording can be larger than a request to the app may carry. { call_id, employee_id }.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { call_id?: unknown; employee_id?: unknown } | null;
  const callId = typeof body?.call_id === "string" ? body.call_id : "";
  const employeeId = typeof body?.employee_id === "string" ? body.employee_id : "";

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  const { data: employee } = await supabase.from("ai_employees").select("business_id").eq("id", employeeId).maybeSingle();
  const path = employee ? recordingPath(employee.business_id, callId) : null;
  if (!path) return NextResponse.json({ error: "No call has that id." }, { status: 404 });

  const { data, error } = await supabase.storage.from(RECORDINGS_BUCKET).createSignedUploadUrl(path, { upsert: true });
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Couldn't make an upload link." }, { status: 500 });
  return NextResponse.json({ url: data.signedUrl });
}
