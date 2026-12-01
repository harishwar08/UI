import Link from "next/link";

import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { CallTable } from "@/components/admin/CallTable";
import { Empty, PageHeader, Panel, Section, Stat, td, th } from "@/components/admin/parts";
import { listCalls } from "@/lib/admin/activity";
import { ago, day, duration, label, rupees } from "@/lib/admin/format";
import { readOverview, recentSignups } from "@/lib/admin/overview";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Overview" };

/** What is happening across the platform right now and today, and what needs the admin. */
export default async function AdminOverviewPage() {
  const supabase = createAdminClient();
  if (!supabase) return <Empty>The database isn&apos;t configured on this server.</Empty>;
  const [o, signups, latest] = await Promise.all([readOverview(supabase), recentSignups(supabase), listCalls(supabase, { limit: 8 })]);

  const linesUsed = o.now.liveCalls + o.now.liveTestCalls;
  const answerRate = o.today.calls ? Math.round((o.today.answered / o.today.calls) * 100) : null;
  const attention = o.attention;
  const attentionCount = attention.negativeBalances.length + attention.failuresByReason.length + (attention.engineMoves ? 1 : 0) + (attention.newSetupRequests ? 1 : 0) + (attention.stuckContacts ? 1 : 0);

  return (
    <>
      <PageHeader title="Overview" intro="Everything happening across Repeat Free. Today means since midnight India time." aside={<AutoRefresh seconds={20} />} />

      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-neutral-400">Right now</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Calls in progress" value={o.now.liveCalls} sub={`${o.now.liveTestCalls} test call${o.now.liveTestCalls === 1 ? "" : "s"} too`} tone={o.now.liveCalls ? "good" : "plain"} href="/admin/activity?filter=live" />
        <Stat
          label="Platform lines"
          value={`${Math.min(linesUsed, o.now.platformLines)} / ${o.now.platformLines}`}
          sub={linesUsed >= o.now.platformLines ? "All busy: new test calls wait" : "In use / available"}
          tone={linesUsed >= o.now.platformLines ? "warn" : "plain"}
        />
        <Stat label="Campaigns running" value={o.now.runningCampaigns} sub={`${o.now.queuedContacts.toLocaleString("en-IN")} contacts queued`} />
        <Stat
          label="Voice engine"
          value={o.now.workers ? `${o.now.workers} awake` : "Asleep"}
          sub={o.now.workers ? `${o.now.workerCalls} / ${o.now.workerCapacity} call slots busy` : "Wakes on the next call (LiveKit free plan)"}
        />
      </div>

      <h2 className="mb-3 mt-8 text-xs font-semibold uppercase tracking-wider text-neutral-400">Today</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Calls" value={o.today.calls} sub={`${o.today.answered} answered · ${o.today.noAnswer} no answer · ${o.today.failed} failed`} href="/admin/activity" />
        <Stat label="Answer rate" value={answerRate === null ? "—" : `${answerRate}%`} sub={`Talk time ${duration(o.today.talkSeconds)}`} />
        <Stat label="Charged for calls" value={rupees(o.today.chargedPaise)} sub={`${o.today.testCalls} test calls · ${o.today.newLeads} new leads`} />
        <Stat label="Failed to start" value={o.today.failures} sub="Calls refused before dialling" tone={o.today.failures ? "warn" : "plain"} href="/admin/activity#failures" />
      </div>

      <h2 className="mb-3 mt-8 text-xs font-semibold uppercase tracking-wider text-neutral-400">Accounts and money</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Accounts" value={o.accounts.total} sub={`${o.accounts.newThisWeek} new this week`} href="/admin/accounts" />
        <Stat label="With live agents" value={o.accounts.withLiveAgents} sub={`of ${o.accounts.total} accounts`} />
        <Stat label="On platform number" value={o.accounts.onPlatformNumber} sub="Allowed for everything" />
        <Stat label="Paid this month" value={rupees(o.month.paidPaise)} sub={`${o.month.payments} payment${o.month.payments === 1 ? "" : "s"}`} />
      </div>

      <Section title={attentionCount ? `Needs attention (${attentionCount})` : "Needs attention"}>
        {attentionCount === 0 ? (
          <Empty>Nothing needs you right now.</Empty>
        ) : (
          <ul className="grid gap-2">
            {attention.newSetupRequests > 0 && (
              <Alert tone="info" href="/admin/requests?status=new">
                {attention.newSetupRequests} setup request{attention.newSetupRequests === 1 ? "" : "s"} waiting for a reply.
              </Alert>
            )}
            {attention.failuresByReason.map((f) => (
              <Alert key={f.reason} tone="warn" href="/admin/activity#failures">
                {f.count} call{f.count === 1 ? "" : "s"} refused in the last 24 h: {label(f.reason)}. Latest: &ldquo;{f.lastMessage}&rdquo;
              </Alert>
            ))}
            {attention.engineMoves > 0 && (
              <Alert tone="warn">
                The voice engine missed {attention.engineMoves} call{attention.engineMoves === 1 ? "" : "s"} in the last 24 h, so Cartesia took them instead.
              </Alert>
            )}
            {attention.stuckContacts > 0 && (
              <Alert tone="warn">
                {attention.stuckContacts} campaign contact{attention.stuckContacts === 1 ? " has" : "s have"} been &ldquo;calling&rdquo; for over 30 minutes with no result. The call never reported back.
              </Alert>
            )}
            {attention.negativeBalances.map((b) => (
              <Alert key={b.businessId} tone="bad" href={`/admin/accounts/${b.businessId}`}>
                {b.name} is at {rupees(b.balancePaise)}. Once billing is enforced it can&apos;t call until topped up.
              </Alert>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title="Latest calls" aside={<Link href="/admin/activity" className="text-sm text-neutral-400 underline-offset-2 hover:underline">All activity</Link>}>
          <CallTable calls={latest} />
        </Section>
        <Section title="Newest accounts" aside={<Link href="/admin/accounts" className="text-sm text-neutral-400 underline-offset-2 hover:underline">All accounts</Link>}>
          <Panel>
            <table className="w-full text-sm">
              <thead className="border-b border-neutral-800 bg-neutral-800/40">
                <tr>
                  <th className={th}>Business</th>
                  <th className={th}>Joined</th>
                </tr>
              </thead>
              <tbody>
                {signups.map((b) => (
                  <tr key={b.id} className="border-b border-neutral-800/70 last:border-0">
                    <td className={td}>
                      <Link href={`/admin/accounts/${b.id}`} className="font-medium underline-offset-2 hover:underline">
                        {b.name}
                      </Link>
                      <div className="text-xs text-neutral-400">{label(b.industry)}</div>
                    </td>
                    <td className={`${td} whitespace-nowrap text-neutral-400`} title={day(b.created_at)}>
                      {ago(b.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </Section>
      </div>
    </>
  );
}

function Alert({ tone, href, children }: { tone: "info" | "warn" | "bad"; href?: string; children: React.ReactNode }) {
  const style = { info: "border-sky-500/30 bg-sky-500/10 text-sky-300", warn: "border-amber-500/30 bg-amber-500/10 text-amber-300", bad: "border-red-500/30 bg-red-500/10 text-red-300" }[tone];
  return (
    <li className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${style}`}>
      <span className="min-w-0">{children}</span>
      {href && (
        <Link href={href} className="shrink-0 font-medium underline underline-offset-2">
          Open
        </Link>
      )}
    </li>
  );
}
