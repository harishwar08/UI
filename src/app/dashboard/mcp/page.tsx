import { requireDashboardAccess } from "@/lib/auth/session";
import { McpView } from "@/v2/mcp/McpView";

/** MCP: how to connect RepeatFree to an MCP client. Static setup, signed-in owners only. */
export default async function McpPage() {
  await requireDashboardAccess();
  return <McpView />;
}
