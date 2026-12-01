import { toE164 } from "@/lib/phone";

/** What a caller asked to get on WhatsApp, as the call analysis heard it (call_attempts.whatsapp_request). */
export type WhatsAppRequest = {
  /** The things they named, in English, e.g. ["photos", "price list"]; empty for just "the details". */
  items: string[];
  /** Another number they gave for WhatsApp, in E.164; null to use the number on the call. */
  phone: string | null;
};

const MAX_ITEMS = 10;

/** A request read from the analysis model or the database, or null when the caller didn't ask. */
export function readWhatsAppRequest(raw: unknown): WhatsAppRequest | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.requested === false) return null;
  const items = Array.isArray(value.items)
    ? value.items
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, MAX_ITEMS)
    : [];
  const phone = typeof value.phone === "string" || typeof value.phone === "number" ? toE164(String(value.phone)) : null;
  return { items, phone };
}
