import { NextResponse } from "next/server";

import type { DemoCall } from "@/lib/database.types";
import { engineAuthorized } from "@/lib/engine/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const STATUSES: ReadonlySet<DemoCall["status"]> = new Set(["queued", "dialling", "on_call", "ended", "no_answer", "busy", "failed"]);

type DemoCallFields = Partial<Pick<DemoCall, "status" | "answered_at" | "ended_at" | "seconds" | "error">>;

/** The fields a report may set, checked; a string naming what's wrong when one isn't right. */
function readFields(value: unknown): DemoCallFields | string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "fields must be an object";
  const raw = value as Record<string, unknown>;
  const fields: DemoCallFields = {};
  if ("status" in raw) {
    if (typeof raw.status !== "string" || !STATUSES.has(raw.status as DemoCall["status"])) return "status isn't a demo call's status";
    fields.status = raw.status as DemoCall["status"];
  }
  for (const key of ["answered_at", "ended_at"] as const) {
    if (!(key in raw)) continue;
    const at = raw[key];
    if (at === null) fields[key] = null;
    else if (typeof at === "string" && Number.isFinite(Date.parse(at))) fields[key] = at;
    else return `${key} isn't a time`;
  }
  if ("seconds" in raw) {
    const seconds = raw.seconds;
    if (seconds === null) fields.seconds = null;
    else if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) fields.seconds = Math.round(seconds);
    else return "seconds isn't a number of seconds";
  }
  if ("error" in raw) {
    if (raw.error === null) fields.error = null;
    else if (typeof raw.error === "string") fields.error = raw.error.slice(0, 500);
    else return "error isn't text";
  }
  if (!Object.keys(fields).length) return "no fields to set";
  return fields;
}

/**
 * The landing page's demo calls, as the engine worker sees them (voice-agent/runtime/demo_calls.py), so
 * the worker needs only the engine's secret, not the database's service key.
 *   claim: takes the call from "queued" to "dialling", only while it's still queued in its own
 *     room, and answers { claimed } (false once the site has moved it to Cartesia, and then the
 *     worker mustn't ring the visitor too).
 *   report: sets the call's status, answered_at, ended_at, seconds or error; with only_if_queued,
 *     only while it's still queued, so a call the site has since moved is left alone.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action === "claim" || body?.action === "report" ? body.action : null;
  const callId = typeof body?.call_id === "string" ? body.call_id.trim() : "";
  if (!action || !callId || callId.length > 200) return NextResponse.json({ error: "That isn't a demo call request." }, { status: 400 });
  if (body?.only_if_queued !== undefined && typeof body.only_if_queued !== "boolean") {
    return NextResponse.json({ error: "only_if_queued must be true or false." }, { status: 400 });
  }

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  if (action === "claim") {
    const { data, error } = await supabase
      .from("demo_calls")
      .update({ status: "dialling" })
      .eq("id", callId)
      .eq("status", "queued")
      .eq("room", `demo-${callId}`)
      .select("id");
    // The worker reads an error as "can't tell" and rings anyway, as it did talking to the database itself.
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ claimed: Boolean(data?.length) });
  }

  const fields = readFields(body?.fields);
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });
  let query = supabase.from("demo_calls").update(fields).eq("id", callId);
  if (body?.only_if_queued === true) query = query.eq("status", "queued");
  const { data, error } = await query.select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ received: true, updated: Boolean(data?.length) });
}
