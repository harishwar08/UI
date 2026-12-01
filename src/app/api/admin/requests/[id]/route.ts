import { NextResponse } from "next/server";

import { REQUEST_STATUSES, setRequestStatus } from "@/lib/admin/requests";
import { getAdminSession } from "@/lib/auth/admin";
import type { SetupRequest } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/** Admin only: marks a setup request new, contacted or closed. */
export async function POST(request: Request, { params }: RouteContext) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const status = body?.status as SetupRequest["status"];
  if (!REQUEST_STATUSES.includes(status)) return NextResponse.json({ error: "Status must be new, contacted or closed." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  try {
    if (!(await setRequestStatus(supabase, id, status))) return NextResponse.json({ error: "That request wasn't found." }, { status: 404 });
  } catch (err) {
    console.error(`[Admin] ${(err as Error).message}`);
    return NextResponse.json({ error: "Couldn't save that just now. Try again." }, { status: 500 });
  }
  return NextResponse.json({ status });
}
