import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { AI_LIMITS, sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { reviseScript } from "@/lib/studio/ai";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST { agent, config, instruction }: the agent's script with the owner's requested change made
 * by AI. `config` is the editor's current draft, unsaved edits included. Saves nothing: the editor
 * shows what changed, and the owner accepts or discards it. Counts against the daily AI uses.
 */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const body = await request.json().catch(() => null);
  const businessId = await studioAccess(supabase, session, typeof body?.agent === "string" ? body.agent : "");
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, AI_LIMITS.instruction) : "";
  if (!instruction) return NextResponse.json({ error: "Say what you'd like to change." }, { status: 400 });

  const { data: business } = await supabase.from("businesses").select("name, industry").eq("id", businessId).maybeSingle();
  if (!business) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const use = await takeStudioUse(supabase, businessId, "ai");
  if (use !== "ok") {
    const refusal = refusalFor("ai", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  const result = await reviseScript({ config: sanitizeAgentConfig(body.config), instruction, business });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ script: result.value, warnings: result.warnings });
}
