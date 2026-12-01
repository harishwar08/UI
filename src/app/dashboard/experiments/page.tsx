import { loadDeployData } from "@/v2/deploy/kit/load";
import { ExperimentsView } from "@/v2/experiments/ExperimentsView";

/** Experiments: agent versions compared on live traffic. */
export default async function ExperimentsPage() {
  const { agents, canManage } = await loadDeployData();
  return <ExperimentsView agents={agents} canManage={canManage} />;
}
