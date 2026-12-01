import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import type { WhatsAppAsset } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { WHATSAPP_BUCKET } from "@/lib/whatsapp/files";
import { cleanTags, cleanTitle } from "@/lib/whatsapp/materials";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";

type Params = { params: Promise<{ id: string }> };

/** The file, if the caller owns its business. A file of another business reads as not found. */
async function loadAsset(id: string) {
  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Service unavailable" }, { status: 503 }) };
  const { data: asset } = await supabase.from("whatsapp_assets").select("*").eq("id", id).maybeSingle();
  if (!asset) return { error: NextResponse.json({ error: "File not found" }, { status: 404 }) };
  const auth = await requireWhatsAppOwner(asset.business_id);
  if ("error" in auth) return { error: NextResponse.json({ error: "File not found" }, { status: 404 }) };
  return { supabase: auth.supabase, asset };
}

/** Edits a file's title, tags, caption, default and on/off, or moves it up or down the list. */
export async function PATCH(request: Request, { params }: Params) {
  const target = await loadAsset((await params).id);
  if ("error" in target) return target.error;
  const { supabase, asset } = target;
  const body = await request.json().catch(() => null);

  if (body?.move === "up" || body?.move === "down") {
    const { data: neighbour } = await supabase
      .from("whatsapp_assets")
      .select("id, sort_order")
      .eq("business_id", asset.business_id)
      [body.move === "up" ? "lt" : "gt"]("sort_order", asset.sort_order)
      .order("sort_order", { ascending: body.move !== "up" })
      .limit(1)
      .maybeSingle();
    if (neighbour) {
      await supabase.from("whatsapp_assets").update({ sort_order: neighbour.sort_order }).eq("id", asset.id);
      await supabase.from("whatsapp_assets").update({ sort_order: asset.sort_order }).eq("id", neighbour.id);
    }
    return NextResponse.json({ ok: true });
  }

  const patch: Partial<WhatsAppAsset> = {};
  if (body?.title !== undefined) {
    const title = cleanTitle(body.title);
    if (!title) return NextResponse.json({ error: "Give the file a name." }, { status: 400 });
    patch.title = title;
  }
  if (body?.tags !== undefined) patch.tags = cleanTags(body.tags);
  if (body?.caption !== undefined) patch.caption = typeof body.caption === "string" ? body.caption.trim().slice(0, 1000) || null : null;
  if (typeof body?.enabled === "boolean") patch.enabled = body.enabled;
  if (typeof body?.isDefault === "boolean") {
    if (body.isDefault && asset.kind === "video") {
      return NextResponse.json({ error: "A video can't be the first thing sent. Pick a photo or a PDF." }, { status: 400 });
    }
    patch.is_default = body.isDefault;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });

  const { data: saved, error } = await supabase.from("whatsapp_assets").update(patch).eq("id", asset.id).select("*").single();
  if (error) return NextResponse.json({ error: "Could not save the file." }, { status: 500 });

  // Names, tags and on/off are what the agent offers callers.
  if (patch.title !== undefined || patch.tags !== undefined || patch.enabled !== undefined) {
    after(() => syncBusinessAgents(supabase, asset.business_id));
  }
  return NextResponse.json({ asset: saved });
}

export async function DELETE(_request: Request, { params }: Params) {
  const target = await loadAsset((await params).id);
  if ("error" in target) return target.error;
  const { supabase, asset } = target;

  const { error } = await supabase.from("whatsapp_assets").delete().eq("id", asset.id);
  if (error) return NextResponse.json({ error: "Could not remove the file." }, { status: 500 });
  // Messages already sent keep their log entry; the file itself goes. Only a file in this
  // business's own folder: a row written straight through the public API before phase 32 could
  // name another business's file, and that one stays. ".." is refused too, so a path can't
  // start in this folder and climb out of it.
  if (asset.storage_path.startsWith(`${asset.business_id}/`) && !asset.storage_path.split("/").includes("..")) {
    await supabase.storage.from(WHATSAPP_BUCKET).remove([asset.storage_path]);
  }
  after(() => syncBusinessAgents(supabase, asset.business_id));
  return NextResponse.json({ ok: true });
}
