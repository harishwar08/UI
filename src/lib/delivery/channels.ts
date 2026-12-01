import { createHmac } from "crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import type { DeliveryTarget } from "@/lib/database.types";
import { SITE_NAME } from "@/landing/content";
import { validateDestination } from "@/lib/delivery/destinations";
import { formatCapturedValue } from "@/lib/voice/capture-fields";
import {
  OUTCOME_TEXT,
  resultHeadline,
  toSheetRow,
  type CallResultPayload,
} from "@/lib/delivery/payload";

export type SendResult = { ok: true; code?: number } | { ok: false; code?: number; error: string };

const TIMEOUT_MS = 10_000;
const RESEND_URL = "https://api.resend.com/emails";
// Resend's shared test sender works without a verified domain, but only to the account's own address.
const DEFAULT_FROM = `${SITE_NAME} <onboarding@resend.dev>`;

// The most redirects fetch itself follows; past that it fails, as here.
const MAX_REDIRECTS = 20;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const UNREACHABLE = "That address is not reachable from the internet.";

// Addresses our server never posts to, whatever name or redirect leads there: loopback, private,
// link-local (cloud metadata), carrier-grade NAT, benchmarking, multicast and reserved ranges.
// IPv4-mapped IPv6 addresses (::ffff:127.0.0.1) are checked against the IPv4 rules by BlockList.
const BLOCKED = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCKED.addSubnet(network, prefix, "ipv6");
}

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && !BLOCKED.check(address, family === 4 ? "ipv4" : "ipv6");
}

/**
 * Checks where a URL really points before each request, including every redirect hop: the
 * literal-host check in destinations.ts can't see a public name that resolves to a private
 * address, or a public URL that redirects to one. A name that doesn't resolve is reported as the
 * same "Could not connect" fetch gave before. (A DNS answer that changes between this lookup
 * and fetch's own is not covered; that needs an egress proxy.)
 */
async function checkHost(url: URL): Promise<"ok" | "blocked" | "unresolved"> {
  if (url.protocol !== "https:" && url.protocol !== "http:") return "blocked";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return isPublicAddress(host) ? "ok" : "blocked";
  try {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (!addresses.length) return "unresolved";
    return addresses.every((entry) => isPublicAddress(entry.address)) ? "ok" : "blocked";
  } catch {
    return "unresolved";
  }
}

async function post(url: string, body: string, headers: Record<string, string>): Promise<SendResult> {
  // Redirects are followed by hand, the way fetch follows them (a POST answered with 301, 302 or
  // 303 continues as a GET without the body, and the Authorization header stays on the first
  // origin), so every hop is checked first. Apps Script's /exec answers 302 to
  // script.googleusercontent.com, which still works.
  let target = url;
  let method = "POST";
  let requestBody: string | undefined = body;
  let requestHeaders: Record<string, string> = { "Content-Type": "application/json", ...headers };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const current = new URL(target);
      const reach = await checkHost(current);
      if (reach === "blocked") return { ok: false, error: UNREACHABLE };
      if (reach === "unresolved") return { ok: false, error: "Could not connect" };

      const res = await fetch(current, {
        method,
        headers: requestHeaders,
        body: requestBody,
        redirect: "manual",
        signal,
      });
      const location = REDIRECT_STATUSES.has(res.status) ? res.headers.get("location") : null;
      if (location) {
        await res.body?.cancel().catch(() => undefined);
        const next = new URL(location, current);
        if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === "POST")) {
          method = "GET";
          requestBody = undefined;
          requestHeaders = Object.fromEntries(
            Object.entries(requestHeaders).filter(([name]) => name.toLowerCase() !== "content-type")
          );
        }
        if (next.origin !== current.origin) {
          requestHeaders = Object.fromEntries(
            Object.entries(requestHeaders).filter(([name]) => name.toLowerCase() !== "authorization")
          );
        }
        target = next.href;
        continue;
      }

      if (res.ok) return { ok: true, code: res.status };
      const text = (await res.text().catch(() => "")).slice(0, 300);
      return { ok: false, code: res.status, error: `HTTP ${res.status}${text ? `: ${text}` : ""}` };
    }
    return { ok: false, error: "Could not connect" };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return { ok: false, error: timedOut ? "No response within 10 seconds" : "Could not connect" };
  }
}

/** Receivers verify with HMAC-SHA256 of the raw body using the target's secret. */
export function signBody(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

function sendWebhook(target: DeliveryTarget, payload: CallResultPayload) {
  const body = JSON.stringify(payload);
  return post(target.destination, body, {
    "X-Voice-Agent-Event": payload.event,
    "X-Voice-Agent-Signature": signBody(body, target.secret),
  });
}

function sendSheet(target: DeliveryTarget, payload: CallResultPayload) {
  return post(target.destination, JSON.stringify(toSheetRow(payload)), {});
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderEmail(payload: CallResultPayload): { subject: string; html: string; text: string } {
  const { lead, call } = payload;
  const headline = resultHeadline(payload);
  const prefix = payload.event === "test" ? "[Test] " : "";
  const subject = `${prefix}${lead.name} — ${headline}`;

  const rows: Array<[string, string]> = [
    ["Phone", lead.phone],
    ["Result", headline],
    ["Outcome", call.outcome ? OUTCOME_TEXT[call.outcome] ?? call.outcome : "—"],
    ["Source", lead.campaign ? `${lead.source_label} · ${lead.campaign}` : lead.source_label],
    ["Enquiry", lead.enquiry ?? "—"],
    ["Call length", call.duration_seconds ? `${call.duration_seconds}s` : "—"],
  ];
  for (const item of call.captured) {
    const value = formatCapturedValue(item);
    if (value) rows.push([item.label, value]);
  }
  if (call.preferred_visit_at) {
    rows.push([
      "Preferred visit",
      new Date(call.preferred_visit_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    ]);
  }

  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;color:#142036">
  <p style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#53627c;margin:0">${escapeHtml(payload.business.name)} · new call result</p>
  <h1 style="font-size:22px;margin:8px 0 16px">${escapeHtml(lead.name)} — ${escapeHtml(headline)}</h1>
  ${call.summary ? `<p style="background:#f3f6fc;padding:12px 14px;border-radius:8px;line-height:1.5;margin:0 0 16px">${escapeHtml(call.summary)}</p>` : ""}
  <table style="border-collapse:collapse;font-size:14px;width:100%">
    ${rows
      .map(
        ([k, v]) =>
          `<tr><td style="padding:6px 12px 6px 0;color:#53627c;white-space:nowrap;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0">${escapeHtml(v)}</td></tr>`
      )
      .join("")}
  </table>
  ${payload.dashboard_url ? `<p style="margin-top:20px"><a href="${escapeHtml(payload.dashboard_url)}" style="color:#1d4fd8;font-weight:600">Open your dashboard →</a></p>` : ""}
</div>`;

  const text = [
    `${lead.name} — ${headline}`,
    call.summary ?? "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    payload.dashboard_url ?? "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function sendEmail(target: DeliveryTarget, payload: CallResultPayload): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    return Promise.resolve({ ok: false, error: "Email is not set up yet (RESEND_API_KEY missing)" });
  }

  const { subject, html, text } = renderEmail(payload);
  return post(
    RESEND_URL,
    JSON.stringify({
      from: process.env.RESULTS_FROM_EMAIL?.trim() || DEFAULT_FROM,
      to: [target.destination],
      subject,
      html,
      text,
    }),
    { Authorization: `Bearer ${key}` }
  );
}

export async function sendToTarget(target: DeliveryTarget, payload: CallResultPayload): Promise<SendResult> {
  // The same check as when the destination was added: a row written straight through the
  // public API before phase 32 never went through it, and our server must not post to it.
  if (validateDestination(target.kind, target.destination)) {
    return { ok: false, error: "This destination failed our checks. Remove it and add it again." };
  }
  switch (target.kind) {
    case "email":
      return sendEmail(target, payload);
    case "sheet":
      return sendSheet(target, payload);
    case "webhook":
      return sendWebhook(target, payload);
  }
}
