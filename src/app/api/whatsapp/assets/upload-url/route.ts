import { randomUUID } from "crypto";
import { NextResponse } from "next/server";

import { WHATSAPP_BUCKET } from "@/lib/whatsapp/files";
import { MATERIAL_TYPES } from "@/lib/whatsapp/materials";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";

/**
 * A one-time link for the browser to upload one file straight to storage: brochures and videos
 * are too big to pass through a serverless function. The file is checked again when it is added.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;

  const type = MATERIAL_TYPES[String(body?.mimeType ?? "")];
  if (!type) return NextResponse.json({ error: "Upload a JPG or PNG photo, a PDF or an MP4 video." }, { status: 400 });
  const size = Number(body?.size);
  if (!Number.isFinite(size) || size <= 0 || size > type.maxBytes) {
    return NextResponse.json({ error: `That file is over ${type.maxBytes / 1024 / 1024} MB, WhatsApp's limit for it.` }, { status: 413 });
  }

  const path = `${auth.businessId}/assets/${randomUUID()}.${type.ext}`;
  const { data, error } = await auth.supabase.storage.from(WHATSAPP_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: `Could not start the upload: ${error?.message}` }, { status: 500 });
  return NextResponse.json({ path: data.path, token: data.token });
}
