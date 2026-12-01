import { requireDashboardAccess } from "@/lib/auth/session";
import { DeployView } from "@/v2/deploy/DeployView";

/** Deploy with code: the APIs and recipes for running agents from your own systems. */
export default async function DeployPage() {
  await requireDashboardAccess();
  return <DeployView />;
}
