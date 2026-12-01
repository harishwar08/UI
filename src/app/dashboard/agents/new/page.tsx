import { requireDashboardAccess } from "@/lib/auth/session";
import { NewAgentView } from "@/v2/agents/list/NewAgentView";

type PageProps = { searchParams: Promise<{ template?: string | string[]; ai?: string | string[] }> };

/** Creates an agent from a template (`?template=`), optionally opening Ask AI on it (`&ai=1`). */
export default async function NewAgentPage({ searchParams }: PageProps) {
  await requireDashboardAccess();
  const { template, ai } = await searchParams;
  return <NewAgentView templateId={typeof template === "string" ? template : null} withAi={ai === "1"} />;
}
