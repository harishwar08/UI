import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { AI_LIMITS } from "@/lib/studio/agent-config";
import { draftAgent } from "@/lib/studio/ai";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { findTemplate, readWizardChoice } from "@/lib/studio/templates";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST { name, purpose, language, extra?, description, template? }: a draft agent written by AI
 * from the owner's description, for the creation wizard to show. Saves nothing; counts against the
 * business's daily AI uses.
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
  const choice = readWizardChoice(body);
  if ("error" in choice) return NextResponse.json({ error: choice.error }, { status: 400 });
  const description = typeof body?.description === "string" ? body.description.trim().slice(0, AI_LIMITS.description) : "";
  if (!description) return NextResponse.json({ error: "Describe what the agent should do." }, { status: 400 });

  const use = await takeStudioUse(supabase, business.id, "ai");
  if (use !== "ok") {
    const refusal = refusalFor("ai", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  const result = await draftAgent({
    choice,
    description,
    template: findTemplate(body.template),
    business: { name: business.name, industry: business.industry },
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ draft: result.value, warnings: result.warnings });
}
