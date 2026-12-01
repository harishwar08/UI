import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { WHATSAPP_BUCKET } from "@/lib/whatsapp/materials";

type AdminClient = SupabaseClient<Database>;

export { WHATSAPP_BUCKET };

/*
 * WhatsApp files live in one private bucket: materials at <business>/assets/..., files
 * customers send at <business>/inbound/<message id>.<ext>. Meta and the dashboard get
 * short-lived signed links, never the bucket itself.
 */

// Long enough for Meta to fetch a file it was told to send; it fetches when it sends.
const SEND_LINK_SECONDS = 60 * 60;
const VIEW_LINK_SECONDS = 30 * 60;
// The bucket's own limit, so a bigger file a customer sends is logged without its copy.
const MAX_STORED_BYTES = 16 * 1024 * 1024;

/** A link Meta can fetch the file from to send it. */
export async function sendLink(supabase: AdminClient, storagePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(WHATSAPP_BUCKET).createSignedUrl(storagePath, SEND_LINK_SECONDS);
  if (error) console.warn(`[WhatsApp] No link for ${storagePath}: ${error.message}`);
  return data?.signedUrl ?? null;
}

/** Links for the dashboard to show files with, by storage path. */
export async function viewLinks(supabase: AdminClient, paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths)];
  if (!unique.length) return {};
  const { data, error } = await supabase.storage.from(WHATSAPP_BUCKET).createSignedUrls(unique, VIEW_LINK_SECONDS);
  if (error) return {};
  const links: Record<string, string> = {};
  (data ?? []).forEach((item, i) => {
    if (item.signedUrl) links[unique[i]] = item.signedUrl;
  });
  return links;
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "application/pdf": "pdf",
};

/** Keeps a copy of a file a customer sent, since Meta's own link expires. Returns its path, or null. */
export async function storeInboundFile(
  supabase: AdminClient,
  businessId: string,
  messageId: string,
  file: { bytes: ArrayBuffer; mimeType: string }
): Promise<string | null> {
  if (file.bytes.byteLength > MAX_STORED_BYTES) return null;
  const mimeType = file.mimeType.split(";")[0].trim();
  const name = messageId.replace(/[^A-Za-z0-9_-]/g, "_");
  const path = `${businessId}/inbound/${name}.${EXTENSIONS[mimeType] ?? "bin"}`;
  const { error } = await supabase.storage
    .from(WHATSAPP_BUCKET)
    .upload(path, Buffer.from(file.bytes), { contentType: mimeType, upsert: true });
  if (error) {
    console.warn(`[WhatsApp] Could not store ${messageId}: ${error.message}`);
    return null;
  }
  return path;
}

/** Removes every WhatsApp file of a business, when the client is deleted. */
export async function removeBusinessWhatsAppFiles(supabase: AdminClient, businessId: string) {
  for (const folder of ["assets", "inbound"]) {
    const prefix = `${businessId}/${folder}`;
    for (;;) {
      const { data, error } = await supabase.storage.from(WHATSAPP_BUCKET).list(prefix, { limit: 1000 });
      const files = (data ?? []).filter((entry) => entry.id).map((entry) => `${prefix}/${entry.name}`);
      if (error || !files.length) break;
      const { error: removeError } = await supabase.storage.from(WHATSAPP_BUCKET).remove(files);
      if (removeError) break;
    }
  }
}
