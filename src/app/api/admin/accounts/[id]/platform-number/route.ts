import { NextResponse } from "next/server";

import { setPlatformNumber } from "@/lib/admin/accounts";
import { getAdminSession } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/** Admin only: { allowed: true } lets the account use the platform's number for everything; false takes it away. */
export async function POST(request: Request, { params }: RouteContext) {
  const session = await getAdminSession();
  // Not an admin: the route doesn't exist, as the page doesn't.
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { allowed?: unknown } | null;
  if (typeof body?.allowed !== "boolean") return NextResponse.json({ error: "Send { allowed: true } or { allowed: false }." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  try {
    if (!(await setPlatformNumber(supabase, id, body.allowed))) return NextResponse.json({ error: "That account wasn't found." }, { status: 404 });
  } catch (err) {
    console.error(`[Admin] ${session.email}: ${(err as Error).message}`);
    return NextResponse.json({ error: "Couldn't save that just now. Try again." }, { status: 500 });
  }
  console.info(`[Admin] ${session.email} set the platform number ${body.allowed ? "on" : "off"} for ${id}`);
  return NextResponse.json({ allowed: body.allowed });
}
