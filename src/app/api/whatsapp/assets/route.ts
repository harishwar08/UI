import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { viewLinks, WHATSAPP_BUCKET } from "@/lib/whatsapp/files";
import { cleanTags, cleanTitle, MATERIAL_TYPES, titleFromFileName } from "@/lib/whatsapp/materials";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";

const UPLOADED_NAME = /^[0-9a-f-]{36}\.(jpg|png|pdf|mp4)$/;

/**
 * Adds a file the browser just uploaded with an upload link. Its type and size are read from
 * storage, not taken from the request, and a file that breaks the rules is removed again.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const folder = `${businessId}/assets`;
  const path = String(body?.path ?? "");
  const name = path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : "";
  if (!UPLOADED_NAME.test(name)) return NextResponse.json({ error: "Unknown upload. Please try again." }, { status: 400 });

  const { data: listed } = await supabase.storage.from(WHATSAPP_BUCKET).list(folder, { search: name, limit: 1 });
  const stored = listed?.find((entry) => entry.name === name);
  const mimeType = String(stored?.metadata?.mimetype ?? "");
  const size = Number(stored?.metadata?.size ?? 0);
  const type = MATERIAL_TYPES[mimeType];
  if (!stored || !type || size <= 0 || size > type.maxBytes) {
    if (stored) await supabase.storage.from(WHATSAPP_BUCKET).remove([path]);
    return NextResponse.json({ error: "That file can't be sent on WhatsApp. Use a JPG or PNG photo, a PDF or an MP4 video." }, { status: 400 });
  }

  const fileName = typeof body?.fileName === "string" ? body.fileName.trim().slice(0, 120) : "";
  const { data: existing, error: readError } = await supabase
    .from("whatsapp_assets")
    .select("sort_order, is_default")
    .eq("business_id", businessId)
    .order("sort_order", { ascending: false });
  if (beforeWhatsAppMigration(readError)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });

  const { data: asset, error } = await supabase
    .from("whatsapp_assets")
    .insert({
      business_id: businessId,
      kind: type.kind,
      title: cleanTitle(body?.title) || titleFromFileName(fileName || name),
      tags: cleanTags(body?.tags),
      caption: typeof body?.caption === "string" ? body.caption.trim().slice(0, 1000) || null : null,
      storage_path: path,
      mime_type: mimeType,
      file_name: fileName || null,
      // The first photo or brochure is what a caller who asked for "the details" gets.
      is_default: type.kind !== "video" && !(existing ?? []).some((a) => a.is_default),
      sort_order: (existing?.[0]?.sort_order ?? -1) + 1,
    })
    .select("*")
    .single();
  if (error || !asset) {
    await supabase.storage.from(WHATSAPP_BUCKET).remove([path]);
    return NextResponse.json({ error: `Could not add the file: ${error?.message}` }, { status: 500 });
  }

  // The agent learns it can offer this.
  after(() => syncBusinessAgents(supabase, businessId));
  const links = await viewLinks(supabase, [path]);
  return NextResponse.json({ asset: { ...asset, url: links[path] ?? null } }, { status: 201 });
}
