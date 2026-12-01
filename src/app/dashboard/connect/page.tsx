import { requireDashboardAccess } from "@/lib/auth/session";
import { ConnectView } from "@/v2/connect/ConnectView";

/** Connect: send call data to the business's own servers. */
export default async function ConnectPage() {
  await requireDashboardAccess();
  return <ConnectView />;
}
