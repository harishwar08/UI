import { NextResponse } from "next/server";

import { requestOrigin } from "@/lib/public-url";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }

  return NextResponse.redirect(`${requestOrigin(request)}/`, { status: 303 });
}
