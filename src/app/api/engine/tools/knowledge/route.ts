import { NextResponse } from "next/server";

import { answerFromKnowledge } from "@/lib/cartesia/agents";
import { engineAuthorized } from "@/lib/engine/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The knowledge lookup our engine's agents call during a call with { employee_id, question },
 * for documents that didn't fit in the prompt. The same search as Cartesia's business_knowledge
 * tool (/api/voice/cartesia/knowledge), answered in plain text.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { employee_id?: unknown; question?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.slice(0, 500) : "";
  const employeeId = typeof body?.employee_id === "string" ? body.employee_id : "";

  const supabase = createAdminClient();
  if (!supabase) return text("Business information is unavailable right now.", 503);

  const { data: employee } = await supabase.from("ai_employees").select("id, name, business_id").eq("id", employeeId).maybeSingle();
  if (!employee) return text("There are no business facts for this agent. Say you will check and have the team call back.");

  try {
    return text(await answerFromKnowledge(supabase, { employeeId: employee.id, employeeName: employee.name, businessId: employee.business_id }, question));
  } catch (err) {
    console.error("[Engine knowledge]", err);
    return text("Business information is unavailable right now.", 500);
  }
}

function text(body: string, status = 200) {
  return new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
