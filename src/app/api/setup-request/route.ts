import { NextResponse } from "next/server";

import { CONTACT, SITE_NAME } from "@/landing/content";
import { normalizeIndianMobile } from "@/landing/demo-call/dispatch";
import { AGENT_JOBS, BUSINESS_TYPES, CALL_VOLUMES, LANGUAGES, NOTES_MAX, OTHER, OTHER_MAX } from "@/landing/setup-request/questions";
import { clientIpFrom, hashIp } from "@/lib/leads/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { TURNSTILE_REFUSED, verifyTurnstile } from "@/lib/turnstile";

/**
 * A landing-page visitor asks us to set the product up for their business, for the special
 * discount. Each request is saved (phase 51) and emailed to SETUP_REQUEST_EMAIL, or to CONTACT;
 * either one landing is enough. Anyone can post here, so each visitor and number are capped.
 */

const PER_VISITOR_PER_HOUR = 5;
const PER_NUMBER_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60_000;

function refuse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/** Trimmed text up to max characters, or null when empty or not text. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed ? trimmed.slice(0, max) : null;
}

/** Only the given choices, each once. */
function picks(value: unknown, allowed: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return allowed.filter((choice) => value.includes(choice));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = text(body?.name, 80);
  if (!name) return refuse(400, "Please enter your name.");
  const phone = normalizeIndianMobile(body?.phone);
  if (!phone) return refuse(400, "Enter a 10-digit Indian mobile number.");
  const email = text(body?.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refuse(400, "That email address doesn't look right.");
  const businessName = text(body?.businessName, 120);
  if (!businessName) return refuse(400, "Please enter your business name.");
  const businessType = BUSINESS_TYPES.find((t) => t === body?.businessType);
  if (!businessType) return refuse(400, "Please pick your type of business.");
  // "Other" carries the visitor's own words, when they typed some, as "Other: …" in the same list.
  const wantsOther = text(body?.wantsOther, OTHER_MAX);
  const wants = picks(body?.wants, [...AGENT_JOBS, OTHER]).map((w) => (w === OTHER && wantsOther ? `${OTHER}: ${wantsOther}` : w));
  const callsPerMonth = CALL_VOLUMES.find((v) => v === body?.callsPerMonth) ?? null;
  const languages = picks(body?.languages, LANGUAGES);
  // Line breaks are kept in the notes, unlike the one-line fields.
  const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, NOTES_MAX) || null : null;

  const ip = clientIpFrom(request);
  if (!(await verifyTurnstile(body?.turnstileToken, ip))) return refuse(403, TURNSTILE_REFUSED);

  const supabase = createAdminClient();
  const ipHash = hashIp(ip);
  const since = new Date(Date.now() - DAY_MS).toISOString();

  if (supabase) {
    if (ipHash) {
      const { count } = await supabase
        .from("setup_requests")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", new Date(Date.now() - 60 * 60_000).toISOString());
      if ((count ?? 0) >= PER_VISITOR_PER_HOUR) return refuse(429, "Too many requests from here. Please try again in an hour.");
    }
    const { count } = await supabase
      .from("setup_requests")
      .select("id", { count: "exact", head: true })
      .eq("phone", phone)
      .gte("created_at", since);
    if ((count ?? 0) >= PER_NUMBER_PER_DAY) return refuse(429, "We already have your request. We'll call you soon.");
  }

  const row = {
    name,
    phone,
    email,
    business_name: businessName,
    business_type: businessType,
    wants,
    calls_per_month: callsPerMonth,
    languages,
    notes,
    ip_hash: ipHash,
  };
  const saveError = supabase
    ? (await supabase.from("setup_requests").insert(row)).error?.message ?? null
    : "no Supabase admin client";
  // Most likely phase 51 hasn't been applied yet; the email still carries the request.
  if (saveError) console.error("[setup-request] can't save the request:", saveError);

  const emailed = await emailRequest(row);
  if (saveError && !emailed) return refuse(503, `We couldn't send your request. Please write to ${CONTACT} or try again.`);

  return NextResponse.json({ ok: true });
}

/** Answers whether Resend took the email. Never throws. */
async function emailRequest(r: {
  name: string;
  phone: string;
  email: string | null;
  business_name: string;
  business_type: string;
  wants: string[];
  calls_per_month: string | null;
  languages: string[];
  notes: string | null;
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return false;
  const lines = [
    `Name: ${r.name}`,
    `Phone: ${r.phone}`,
    `Email: ${r.email ?? "—"}`,
    `Business: ${r.business_name} (${r.business_type})`,
    `Agent should: ${r.wants.join(", ") || "—"}`,
    `Calls a month: ${r.calls_per_month ?? "—"}`,
    `Languages: ${r.languages.join(", ") || "—"}`,
    "",
    r.notes ?? "",
  ];
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESULTS_FROM_EMAIL?.trim() || `${SITE_NAME} <onboarding@resend.dev>`,
      to: [process.env.SETUP_REQUEST_EMAIL?.trim() || CONTACT],
      ...(r.email ? { reply_to: r.email } : {}),
      subject: `[${SITE_NAME}] Setup request: ${r.business_name}`,
      text: lines.join("\n").trim(),
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch((err: Error) => err);
  if (res instanceof Error || !res.ok) {
    console.error(`[setup-request] email failed: ${res instanceof Error ? res.message : `${res.status} ${await res.text()}`}`);
    return false;
  }
  return true;
}
