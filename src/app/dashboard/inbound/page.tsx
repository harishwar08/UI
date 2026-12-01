import { loadDeployData } from "@/v2/deploy/kit/load";
import { InboundView } from "@/v2/inbound/InboundView";

/** Inbound calls: which agent answers which of the business's numbers. */
export default async function InboundPage() {
  const { agents, numbers, canManage } = await loadDeployData();
  return <InboundView agents={agents} numbers={numbers} canManage={canManage} />;
}
