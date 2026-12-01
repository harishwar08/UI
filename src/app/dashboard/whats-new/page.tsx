import { requireDashboardAccess } from "@/lib/auth/session";
import { WhatsNewView } from "@/v2/whats-new/WhatsNewView";

/** What's new: RepeatFree's changelog. */
export default async function WhatsNewPage() {
  await requireDashboardAccess();
  return <WhatsNewView />;
}
