import { requireDashboardAccess } from "@/lib/auth/session";
import { BoardsView } from "@/v2/boards/BoardsView";

/** Boards: shareable dashboards of the business's call data. */
export default async function BoardsPage() {
  const session = await requireDashboardAccess();
  const owner = session.profile.full_name?.trim() || session.email || "You";
  return <BoardsView owner={owner} />;
}
