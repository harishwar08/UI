import { NextResponse } from "next/server";

import { canAccessBusiness, canManageBusiness, getAccessScope } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { sanitizeKnowledgeView } from "@/lib/rag/knowledge-view";
import { photoLinks, removePhoto, savePhoto, storedPhotoKeys } from "@/lib/rag/photo-store";
import { PHOTO_MAX_UPLOAD_BYTES, productKeys } from "@/lib/rag/product-photos";
import { createAdminClient } from "@/lib/supabase/admin";

const KEY = /^[a-z0-9-]+--[a-z0-9-]+$/;

/** The document, if the caller may see it, and whether they may change its photos (owners). */
async function loadDocument(id: string) {
  const session = await getSessionContext();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Database client unavailable" }, { status: 500 }) };

  const { data: doc } = await supabase
    .from("knowledge_documents")
    .select("id, business_id, metadata")
    .eq("id", id)
    .maybeSingle();
  const scope = await getAccessScope(supabase, session);
  if (!doc || !canAccessBusiness(scope, doc.business_id)) {
    return { error: NextResponse.json({ error: "Document not found" }, { status: 404 }) };
  }
  const canEdit = await canManageBusiness(supabase, session, doc.business_id);
  return { supabase, doc, canEdit };
}

const ownersOnly = () => NextResponse.json({ error: "Only the business owner can change photos." }, { status: 403 });

/** Signed links to a document's product photos, by photo key, and whether the caller may change them. */
export async function GET(request: Request) {
  const target = await loadDocument(new URL(request.url).searchParams.get("id") ?? "");
  if ("error" in target) return target.error;
  try {
    const photos = await photoLinks(target.supabase, target.doc, await storedPhotoKeys(target.supabase, target.doc));
    return NextResponse.json({ photos, canEdit: target.canEdit });
  } catch (err) {
    return NextResponse.json({ error: `Could not load the photos: ${(err as Error).message}` }, { status: 500 });
  }
}

/** Adds or replaces a product's photo: form fields id, key and photo (JPG, PNG or WebP up to 5 MB). */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const target = await loadDocument(String(form?.get("id") ?? ""));
  if ("error" in target) return target.error;
  if (!target.canEdit) return ownersOnly();

  const key = String(form?.get("key") ?? "");
  const view = sanitizeKnowledgeView(target.doc.metadata?.view);
  if (!KEY.test(key) || !view || !productKeys(view.sections).has(key)) {
    return NextResponse.json({ error: "That product is no longer in this document. Reload the page." }, { status: 400 });
  }
  const photo = form?.get("photo");
  if (!(photo instanceof File) || !photo.size) return NextResponse.json({ error: "Choose a photo to upload." }, { status: 400 });
  if (photo.size > PHOTO_MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "That photo is over 5 MB. Choose a smaller one." }, { status: 413 });
  }

  try {
    const saved = await savePhoto(target.supabase, target.doc, key, Buffer.from(await photo.arrayBuffer()));
    return "error" in saved ? NextResponse.json(saved, { status: 400 }) : NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

/** Removes a product's photo: ?id=<document>&key=<photo key>. */
export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const target = await loadDocument(searchParams.get("id") ?? "");
  if ("error" in target) return target.error;
  if (!target.canEdit) return ownersOnly();

  const key = searchParams.get("key") ?? "";
  if (!KEY.test(key)) return NextResponse.json({ error: "Unknown photo." }, { status: 400 });
  const error = await removePhoto(target.supabase, target.doc, key);
  return error
    ? NextResponse.json({ error: `Could not remove the photo: ${error}` }, { status: 500 })
    : NextResponse.json({ success: true });
}
