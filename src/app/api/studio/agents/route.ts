import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { DEFAULT_VOICE_ID, LIMITS, sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { nativeVoiceFor } from "@/lib/studio/voice-library";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST { name, draft? }: creates a new agent in the Studio for the caller's business, an AI
 * employee plus its draft, from the creation wizard's draft when there is one. Nothing reaches
 * Cartesia until it is published, and new leads keep going to the business's first agent.
 */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  if (!business || !(await canManageBusiness(supabase, session, business.id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, LIMITS.name) : "";
  if (!name) return NextResponse.json({ error: "Give the agent a name." }, { status: 400 });

  const given = sanitizeAgentConfig(body?.draft ?? {});
  const draft = sanitizeAgentConfig({ ...given, identity: { ...given.identity, name } });
  // The default voice is a Telugu speaker; an agent in another language gets a native one.
  if (draft.languages.main !== "te" && draft.voice.voiceId === DEFAULT_VOICE_ID) {
    draft.voice.voiceId = (await nativeVoiceFor(draft.languages.main)) ?? DEFAULT_VOICE_ID;
  }

  // A business's agents share one WhatsApp setup (whatsapp/connect.ts writes it to each), so a new
  // one starts with it rather than with WhatsApp off.
  const { data: first } = await supabase
    .from("ai_employees")
    .select("whatsapp_settings")
    .eq("business_id", business.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  const { data: employee, error } = await supabase
    .from("ai_employees")
    .insert({ business_id: business.id, name, status: "draft", ...(first?.whatsapp_settings ? { whatsapp_settings: first.whatsapp_settings } : {}) })
    .select("id")
    .single();
  if (error || !employee) return NextResponse.json({ error: "Could not create the agent." }, { status: 500 });

  // New agents take their calls on our own engine; going live still makes the Cartesia copy it falls back on.
  const config = await supabase
    .from("agent_configs")
    .insert({ ai_employee_id: employee.id, business_id: business.id, draft, draft_revision: 1, runtime: "engine", updated_by: session.userId });
  if (config.error) {
    // An employee without its Studio config would be an agent nobody can edit: take it back out.
    await supabase.from("ai_employees").delete().eq("id", employee.id);
    return NextResponse.json({ error: "Could not create the agent." }, { status: 500 });
  }
  return NextResponse.json({ id: employee.id }, { status: 201 });
}
