import { NextResponse } from "next/server";

import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

const PAGE = 1000;
const MAX_LEADS = 50_000;

const COLUMNS = ["Created", "Name", "Phone", "Email", "Enquiry", "Source", "Status", "Callback at", "UTM source", "UTM campaign"];

/**
 * A cell as CSV. Text that a spreadsheet would run as a formula (=, +, -, @) gets a leading
 * apostrophe; plain phone numbers like +919876543210 stay as they are.
 */
function cell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^\+\d{8,15}$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Every lead of the owner's business as a CSV file, newest first. Owners only. */
export async function GET() {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });

  const businessId = primaryBusinessId(await getAccessScope(supabase, session));
  if (!businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return NextResponse.json({ error: "Only the business owner can export leads." }, { status: 403 });
  }

  const lines = [COLUMNS.join(",")];
  for (let from = 0; from < MAX_LEADS; from += PAGE) {
    const { data, error } = await supabase
      .from("leads")
      .select("created_at, name, phone, email, enquiry, source, status, callback_at, utm")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) return NextResponse.json({ error: "Could not read your leads." }, { status: 500 });
    for (const lead of data ?? []) {
      const utm = (lead.utm ?? {}) as Record<string, unknown>;
      lines.push(
        [lead.created_at, lead.name, lead.phone, lead.email, lead.enquiry, lead.source, lead.status, lead.callback_at, utm.utm_source, utm.utm_campaign]
          .map(cell)
          .join(",")
      );
    }
    if ((data ?? []).length < PAGE) break;
  }

  const day = new Date().toISOString().slice(0, 10);
  // The byte-order mark makes Excel read the file as UTF-8, so ₹ and Indian scripts show.
  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
