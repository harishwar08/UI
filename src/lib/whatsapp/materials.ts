import type { WhatsAppAsset } from "@/lib/database.types";

/** The private bucket every WhatsApp file lives in (made by the phase 27 migration). */
export const WHATSAPP_BUCKET = "whatsapp-assets";

/**
 * What a business may upload as WhatsApp material, shared by the upload screen and the server.
 * WhatsApp sends photos as JPG or PNG up to 5 MB and videos as MP4 up to 16 MB; brochures are
 * PDFs, held to the storage bucket's 16 MB. Photos are shrunk to JPG in the browser first.
 */
export const MATERIAL_TYPES: Record<string, { kind: WhatsAppAsset["kind"]; ext: string; maxBytes: number }> = {
  "image/jpeg": { kind: "image", ext: "jpg", maxBytes: 5 * 1024 * 1024 },
  "image/png": { kind: "image", ext: "png", maxBytes: 5 * 1024 * 1024 },
  "application/pdf": { kind: "document", ext: "pdf", maxBytes: 16 * 1024 * 1024 },
  "video/mp4": { kind: "video", ext: "mp4", maxBytes: 16 * 1024 * 1024 },
};

export const MAX_TAGS = 10;

/** "3BHK, floor plan" or a list, as clean tags. */
export function cleanTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const tags = list
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.replace(/\s+/g, " ").trim().slice(0, 40))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

export function cleanTitle(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 120) : "";
}

/** A title from a file name: "front-view_2.jpg" becomes "Front view 2". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleanTitle(base ? base[0].toUpperCase() + base.slice(1) : "File");
}
