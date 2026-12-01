import { notFound } from "next/navigation";

import { AdoptAgentCard } from "@/components/studio/AdoptAgentCard";
import { requireDashboardAccess } from "@/lib/auth/session";
import { adoptableAgent, loadStudioView, studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";
import { AgentEditor, type EditorTab } from "@/v2/agents/editor/AgentEditor";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[]; ai?: string | string[]; q?: string | string[] }> };

const TABS: EditorTab[] = ["instructions", "variables", "tools", "settings", "tests"];
const MAX_PROMPT = 2000;

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The agent editor. `?ai=1&q=…` opens Ask AI with that request; `?tab=` opens a section. */
export default async function AgentPage({ params, searchParams }: PageProps) {
  const session = await requireDashboardAccess();
  const supabase = createAdminClient();
  if (!supabase) notFound();

  const { id } = await params;
  if (!(await studioAccess(supabase, session, id))) {
    // An agent made before the Studio waits for its owner to bring it in.
    const adoptable = await adoptableAgent(supabase, session, id);
    if (!adoptable) notFound();
    return <AdoptAgentCard employeeId={id} name={adoptable.name} callsLastWeek={adoptable.callsLastWeek} />;
  }
  const view = await loadStudioView(supabase, id);
  if ("error" in view) notFound();

  const query = await searchParams;
  const tab = TABS.find((t) => t === one(query.tab)) ?? "instructions";
  const prompt = one(query.ai) === "1" ? (one(query.q)?.trim().slice(0, MAX_PROMPT) || null) : null;
  return <AgentEditor key={id} initial={view} initialTab={tab} initialPrompt={prompt} />;
}
