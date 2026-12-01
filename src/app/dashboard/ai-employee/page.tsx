import Link from "next/link";

import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { AgentDocuments } from "@/components/employee/AgentDocuments";

// The Knowledge base: each agent's documents, one agent at a time. An agent's facts and rules are
// in its Agent Memory in the Studio; business details on Business Information.
export default async function AiEmployeePage() {
  const session = await requireDashboardAccess();
  // The owner's business.
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const employees = [...workspace.aiEmployees].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Knowledge base</h1>
            <p className="mt-1 text-xs text-muted">
              The documents each agent answers from, like brochures, price lists and policies. Pick the agent below: only that agent
              uses what you upload for it, and it also shows in that agent&apos;s Agent Memory in{" "}
              <Link href="/dashboard/studio/agents" className="text-accent hover:underline">
                Agents Studio
              </Link>
              , next to its facts, prices and rules. Your business name, website and what your business does are on{" "}
              <Link href="/dashboard/business" className="text-accent hover:underline">
                Business Information
              </Link>
              .
            </p>
          </div>
          {business && (
            <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-1.5 border border-border text-xs">
              <span className="text-muted">Business:</span>
              <strong className="text-ink font-semibold">{business.name}</strong>
            </div>
          )}
        </div>
      </div>

      <AgentDocuments employees={employees} />
    </div>
  );
}
