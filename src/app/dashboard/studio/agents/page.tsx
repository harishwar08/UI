import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { DeleteAgentButton } from "@/components/studio/DeleteAgentButton";
import { NewAgentButton } from "@/components/studio/NewAgentButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { callsLastWeek, listStudioAgents } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function calls(n: number): string {
  return `${n.toLocaleString("en-IN")} call${n === 1 ? "" : "s"} in the last 7 days`;
}

function studioDetail(agent: { published: boolean; liveFromBefore: boolean; callsLastWeek: number }): string {
  if (agent.published) return calls(agent.callsLastWeek);
  // Brought into the Studio but not published from it: still calling with its earlier script.
  if (agent.liveFromBefore) return `${calls(agent.callsLastWeek)} · earlier script`;
  return "Not published yet";
}

const card = "block rounded-xl border border-border bg-surface p-4 transition hover:border-accent";
const badge = "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold";

const STATUS = {
  live: { label: "Live", tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" },
  paused: { label: "Paused", tone: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300" },
  draft: { label: "Draft", tone: "bg-background text-muted" },
  testing: { label: "Testing", tone: "bg-background text-muted" },
};

type Row = { id: string; name: string; status: keyof typeof STATUS; detail: string; badge?: string };

/**
 * Every agent of the business, edited and published here. An agent made before the Studio is
 * listed the same way; opening it offers to bring it into the Studio.
 */
export default async function StudioAgentsPage() {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const supabase = createAdminClient();
  if (!business || !supabase) notFound();
  if (!(await canManageBusiness(supabase, session, business.id))) notFound();

  const [studio, weekly] = await Promise.all([listStudioAgents(supabase, business.id), callsLastWeek(supabase, business.id)]);
  const studioIds = new Set(studio.map((a) => a.id));
  const rows: Row[] = [
    ...studio.map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      detail: `${studioDetail(agent)} · edited ${when(agent.updatedAt)}`,
      badge: agent.published && agent.unpublishedChanges ? "Unpublished changes" : undefined,
    })),
    ...workspace.aiEmployees
      .filter((e) => !studioIds.has(e.id))
      .map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        detail: `${calls(weekly.get(e.id) ?? 0)} · open it to edit it here`,
      })),
  ];

  return (
    <div>
      <PageHeader
        title="Agents Studio"
        description="Your calling agents: what they say, how they sound and when they end a call. Edit one, publish, and the next call uses it."
        actions={<NewAgentButton />}
      />

      {rows.length === 0 ? (
        <EmptyState
          title="No agents yet"
          description="Tell us what your agent should do in a sentence or two, and it's drafted for you to check, change and publish."
          action={<NewAgentButton label="Create your first agent" />}
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((agent) => (
            <li key={agent.id} className={card}>
              <Link href={`/dashboard/studio/agents/${agent.id}`} className="block">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate font-semibold text-ink">{agent.name}</p>
                  {agent.badge ? <span className={`${badge} border border-border text-muted`}>{agent.badge}</span> : null}
                  <span className={`${badge} ${STATUS[agent.status].tone}`}>{STATUS[agent.status].label}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{agent.detail}</p>
              </Link>
              <div className="mt-3 flex flex-col items-end">
                <DeleteAgentButton id={agent.id} name={agent.name} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
