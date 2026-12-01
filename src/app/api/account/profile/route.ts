import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { formatE164PhoneNumber } from "@/lib/phone";
import { LANGUAGES, TIME_ZONES } from "@/lib/settings/profile";
import { createAdminClient } from "@/lib/supabase/admin";

/** Saves the caller's own name, phone, preferred language and time zone. */
export async function PATCH(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });

  const body = await request.json().catch(() => null);
  const fullName = String(body?.fullName ?? "").trim().slice(0, 100);
  const rawPhone = String(body?.phone ?? "").trim();
  const phone = rawPhone ? formatE164PhoneNumber(rawPhone) : "";
  const language = String(body?.language ?? "");
  const timeZone = String(body?.timeZone ?? "");
  if (!fullName) return NextResponse.json({ error: "Enter your name." }, { status: 400 });
  if (phone && !/^\+\d{8,15}$/.test(phone)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  if (!LANGUAGES.includes(language)) return NextResponse.json({ error: "Choose a language from the list." }, { status: 400 });
  if (!TIME_ZONES.includes(timeZone)) return NextResponse.json({ error: "Choose a time zone from the list." }, { status: 400 });

  const { data: login, error: readError } = await supabase.auth.admin.getUserById(session.userId);
  if (readError || !login.user) return NextResponse.json({ error: "Could not read your login." }, { status: 500 });
  const { error: authError } = await supabase.auth.admin.updateUserById(session.userId, {
    user_metadata: { ...login.user.user_metadata, contact_phone: phone, preferred_language: language, time_zone: timeZone },
  });
  if (authError) return NextResponse.json({ error: "Could not save your details." }, { status: 500 });

  const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", session.userId);
  if (error) return NextResponse.json({ error: "Could not save your name." }, { status: 500 });
  return NextResponse.json({ profile: { fullName, phone, language, timeZone } });
}
