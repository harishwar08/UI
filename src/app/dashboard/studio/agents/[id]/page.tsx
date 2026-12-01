import { notFound } from "next/navigation";

import { AdoptAgentCard } from "@/components/studio/AdoptAgentCard";
import { StudioAgentEditor } from "@/components/studio/StudioAgentEditor";
import { requireDashboardAccess } from "@/lib/auth/session";
import { adoptableAgent, loadStudioView, studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> };

export default async function StudioAgentPage({ params, searchParams }: PageProps) {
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

  const { tab } = await searchParams;
  return <StudioAgentEditor initial={view} initialTab={typeof tab === "string" ? tab : undefined} />;
}
