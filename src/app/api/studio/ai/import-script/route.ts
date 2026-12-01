import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { AI_LIMITS, sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { importScript } from "@/lib/studio/ai";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

// A long script comes back whole from the AI, which can take a while.
export const maxDuration = 120;

/**
 * POST { agent, config, text }: a script the owner wrote elsewhere, split by AI into the agent's
 * opening line, steps, questions and end rules, with notes on anything changed. `config` is the
 * editor's current draft. Saves nothing: the editor shows the result, and the owner replaces the
 * script with it or not. Counts against the daily AI uses.
 */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const body = await request.json().catch(() => null);
  const businessId = await studioAccess(supabase, session, typeof body?.agent === "string" ? body.agent : "");
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Paste your script first." }, { status: 400 });
  if (text.length > AI_LIMITS.pastedScript) {
    return NextResponse.json(
      { error: `A pasted script can be up to ${AI_LIMITS.pastedScript.toLocaleString("en-IN")} characters. Paste the main part, then add the rest by hand.` },
      { status: 400 }
    );
  }

  const { data: business } = await supabase.from("businesses").select("name, industry").eq("id", businessId).maybeSingle();
  if (!business) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const use = await takeStudioUse(supabase, businessId, "ai");
  if (use !== "ok") {
    const refusal = refusalFor("ai", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  const result = await importScript({ config: sanitizeAgentConfig(body.config), text, business });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ script: result.value.script, notes: result.value.notes, warnings: result.warnings });
}
