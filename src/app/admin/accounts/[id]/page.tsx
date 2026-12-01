import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountActions } from "@/components/admin/AccountActions";
import { CallTable } from "@/components/admin/CallTable";
import { Empty, Panel, Pill, Section, Stat, td, th } from "@/components/admin/parts";
import { readAccountDetail } from "@/lib/admin/account";
import { listCalls, listFailures, listTestCalls } from "@/lib/admin/activity";
import { ago, dateTime, day, duration, label, rupees } from "@/lib/admin/format";
import { LEDGER_LABELS } from "@/lib/billing/plans";
import { createAdminClient } from "@/lib/supabase/admin";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const supabase = createAdminClient();
  const { data } = supabase ? await supabase.from("businesses").select("name").eq("id", id).maybeSingle() : { data: null };
  return { title: data?.name ?? "Account" };
}

/** One account in full: owner and team, agents, numbers, campaigns, money, calls, and the admin's actions. */
export default async function AdminAccountPage({ params }: PageProps) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = createAdminClient();
  if (!supabase) return <Empty>The database isn&apos;t configured on this server.</Empty>;

  const [account, calls, failures, tests] = await Promise.all([
    readAccountDetail(supabase, id),
    listCalls(supabase, { businessId: id, limit: 30 }),
    listFailures(supabase, { businessId: id, limit: 10 }),
    listTestCalls(supabase, { businessId: id, limit: 10 }),
  ]);
  if (!account) notFound();
  const { business } = account;
  const owner = account.members.find((m) => m.role === "owner") ?? account.members[0];
  const liveAgents = account.agents.filter((a) => a.live).length;
  const answered = calls.filter((c) => c.status === "connected").length;

  return (
    <>
      <Link href="/admin/accounts" className="text-sm text-neutral-400 underline-offset-2 hover:underline">
        ← All accounts
      </Link>
      <div className="mb-6 mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{business.name}</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {label(business.industry)} · joined {day(business.created_at)}
            {owner?.email && <> · {owner.email}</>}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Pill tone={business.status === "active" ? "good" : "warn"}>{label(business.status)}</Pill>
            <Pill tone="plain">{business.account_type === "self_serve" ? "Signed up" : "Made by us"}</Pill>
            {account.isTest && <Pill tone="info">Test account · TF receipts</Pill>}
            <Pill tone={business.uses_platform_number ? "good" : "plain"}>{business.uses_platform_number ? "Platform number: on" : "Platform number: test calls only"}</Pill>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Balance" value={rupees(account.balancePaise)} tone={account.balancePaise < 0 ? "bad" : "plain"} />
        <Stat label="Agents live" value={`${liveAgents} / ${account.agents.length}`} />
        <Stat label="Own numbers" value={account.numbers.length} />
        <Stat label="Leads" value={account.leadCount.toLocaleString("en-IN")} />
        <Stat label="Recent calls" value={calls.length} sub={`${answered} answered of the last ${calls.length}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AccountActions businessId={business.id} businessName={business.name} usesPlatformNumber={business.uses_platform_number === true} />
        <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-4 text-sm">
          <div className="mb-2 font-semibold">Business details</div>
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <dt className="text-neutral-400">Phone</dt>
            <dd className="tabular-nums">{business.phone ?? "—"}</dd>
            <dt className="text-neutral-400">Email</dt>
            <dd className="break-all">{business.email ?? "—"}</dd>
            <dt className="text-neutral-400">Website</dt>
            <dd className="break-all">{business.website ?? "—"}</dd>
            <dt className="text-neutral-400">What it does</dt>
            <dd>{business.description ?? "—"}</dd>
            <dt className="text-neutral-400">Account ID</dt>
            <dd className="break-all font-mono text-xs text-neutral-400">{business.id}</dd>
          </dl>
        </div>
      </div>

      <Section title="People">
        <Panel>
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-neutral-800 bg-neutral-800/40">
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Role</th>
                <th className={th}>Says they are</th>
                <th className={th}>Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {account.members.map((m) => (
                <tr key={m.userId} className="border-b border-neutral-800/70 last:border-0">
                  <td className={td}>
                    <div className="font-medium">{m.name ?? "—"}</div>
                    <div className="text-xs text-neutral-400">{m.email ?? "No email"}</div>
                  </td>
                  <td className={td}>{label(m.role)}</td>
                  <td className={td}>{label(m.userType)}</td>
                  <td className={`${td} whitespace-nowrap`} title={dateTime(m.lastSignIn)}>
                    {ago(m.lastSignIn)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </Section>

      <Section title={`Agents (${account.agents.length})`}>
        {account.agents.length ? (
          <Panel>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-neutral-800 bg-neutral-800/40">
                <tr>
                  <th className={th}>Agent</th>
                  <th className={th}>State</th>
                  <th className={th}>Runs on</th>
                  <th className={th}>Went live</th>
                </tr>
              </thead>
              <tbody>
                {account.agents.map((a) => (
                  <tr key={a.id} className="border-b border-neutral-800/70 last:border-0">
                    <td className={`${td} font-medium`}>{a.name}</td>
                    <td className={td}>
                      <span className="flex flex-wrap gap-1.5">
                        <Pill tone={a.live ? "good" : "plain"}>{a.live ? "Live" : "Draft"}</Pill>
                        {a.unpublishedChanges && <Pill tone="warn">Unpublished changes</Pill>}
                      </span>
                    </td>
                    <td className={td}>{a.runtime === "engine" ? "Our engine" : a.runtime === "cartesia" ? "Cartesia" : "—"}</td>
                    <td className={`${td} whitespace-nowrap`}>{dateTime(a.publishedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ) : (
          <Empty>No agents yet.</Empty>
        )}
      </Section>

      <Section title={`Phone numbers (${account.numbers.length})`}>
        {account.numbers.length ? (
          <Panel>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-neutral-800 bg-neutral-800/40">
                <tr>
                  <th className={th}>Number</th>
                  <th className={th}>How</th>
                  <th className={th}>State</th>
                  <th className={th}>Agent</th>
                  <th className={th}>Lines</th>
                  <th className={th}>Rent</th>
                  <th className={th}>Last used</th>
                </tr>
              </thead>
              <tbody>
                {account.numbers.map((n) => (
                  <tr key={n.id} className="border-b border-neutral-800/70 last:border-0">
                    <td className={`${td} font-medium tabular-nums`}>{n.number}</td>
                    <td className={td}>{n.source === "bought" ? "Bought" : "Connected"}</td>
                    <td className={td}>
                      <span className="flex flex-wrap gap-1.5">
                        <Pill tone={n.status === "active" ? "good" : n.status === "paused" ? "bad" : "plain"}>{label(n.status)}</Pill>
                        {n.incoming_on === false && <Pill tone="plain">Incoming off</Pill>}
                      </span>
                    </td>
                    <td className={td}>{n.agentName ?? "Any agent"}</td>
                    <td className={`${td} tabular-nums`}>{n.channels}</td>
                    <td className={`${td} tabular-nums`}>{n.monthly_rent_paise ? `${rupees(n.monthly_rent_paise)}/mo` : "—"}</td>
                    <td className={`${td} whitespace-nowrap`}>{ago(n.last_used_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ) : (
          <Empty>No number of its own{business.uses_platform_number ? "; it calls from the platform number." : ". Test calls only, until it buys or connects one."}</Empty>
        )}
      </Section>

      <Section title={`Campaigns (${account.campaigns.length})`}>
        {account.campaigns.length ? (
          <Panel>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-neutral-800 bg-neutral-800/40">
                <tr>
                  <th className={th}>Campaign</th>
                  <th className={th}>State</th>
                  <th className={th}>Agent</th>
                  <th className={th}>Contacts</th>
                  <th className={th}>Started</th>
                </tr>
              </thead>
              <tbody>
                {account.campaigns.map((c) => {
                  const total = Object.values(c.contacts).reduce((n, v) => n + v, 0);
                  const done = (c.contacts.completed ?? 0) + (c.contacts.unreachable ?? 0) + (c.contacts.failed ?? 0) + (c.contacts.do_not_call ?? 0);
                  return (
                    <tr key={c.id} className="border-b border-neutral-800/70 last:border-0">
                      <td className={`${td} font-medium`}>{c.name}</td>
                      <td className={td}>
                        <Pill tone={c.status === "running" ? "good" : c.status === "paused" ? "warn" : "plain"}>{label(c.status)}</Pill>
                      </td>
                      <td className={td}>{c.agentName ?? "—"}</td>
                      <td className={`${td} tabular-nums`}>
                        {done} of {total} done
                        <div className="text-xs text-neutral-400">
                          {c.contacts.completed ?? 0} reached · {c.contacts.queued ?? 0} queued · {c.contacts.calling ?? 0} calling
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{dateTime(c.started_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        ) : (
          <Empty>No campaigns yet.</Empty>
        )}
      </Section>

      <Section title="Recent calls">
        <CallTable calls={calls} showAccount={false} />
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Test calls">
          {tests.length ? (
            <Panel>
              <table className="w-full text-sm">
                <thead className="border-b border-neutral-800 bg-neutral-800/40">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>To</th>
                    <th className={th}>Length</th>
                    <th className={th}>Charged</th>
                  </tr>
                </thead>
                <tbody>
                  {tests.map((t) => (
                    <tr key={t.id} className="border-b border-neutral-800/70 last:border-0">
                      <td className={`${td} whitespace-nowrap`}>{dateTime(t.createdAt)}</td>
                      <td className={`${td} tabular-nums`}>{t.phone ?? "—"}</td>
                      <td className={`${td} tabular-nums`}>{duration(t.seconds)}</td>
                      <td className={`${td} tabular-nums`}>{t.billed ? rupees(t.chargePaise) : "Not settled"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : (
            <Empty>No test calls yet.</Empty>
          )}
        </Section>
        <Section title="Calls refused before dialling">
          {failures.length ? (
            <ul className="grid gap-2">
              {failures.map((f) => (
                <li key={f.id} className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Pill tone="warn">{label(f.reason)}</Pill>
                    <span className="text-xs text-neutral-400">{dateTime(f.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-neutral-300">{f.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>None.</Empty>
          )}
        </Section>
      </div>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Credit history">
          {account.ledger.length ? (
            <Panel>
              <table className="w-full text-sm">
                <thead className="border-b border-neutral-800 bg-neutral-800/40">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>What</th>
                    <th className={`${th} text-right`}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {account.ledger.map((e) => (
                    <tr key={e.id} className="border-b border-neutral-800/70 last:border-0">
                      <td className={`${td} whitespace-nowrap`}>{dateTime(e.created_at)}</td>
                      <td className={td}>
                        {LEDGER_LABELS[e.kind] ?? label(e.kind)}
                        {e.note && <div className="text-xs text-neutral-400">{e.note}</div>}
                      </td>
                      <td className={`${td} text-right tabular-nums ${e.amount_paise < 0 ? "text-neutral-300" : "text-emerald-300"}`}>
                        {e.amount_paise > 0 ? "+" : ""}
                        {rupees(e.amount_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : (
            <Empty>No credit movements yet.</Empty>
          )}
        </Section>
        <Section title="Payments">
          {account.payments.length ? (
            <Panel>
              <table className="w-full text-sm">
                <thead className="border-b border-neutral-800 bg-neutral-800/40">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>Amount</th>
                    <th className={th}>State</th>
                    <th className={th}>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {account.payments.map((p) => (
                    <tr key={p.id} className="border-b border-neutral-800/70 last:border-0">
                      <td className={`${td} whitespace-nowrap`}>{dateTime(p.paid_at ?? p.created_at)}</td>
                      <td className={`${td} tabular-nums`}>
                        {rupees(p.amount_paise)}
                        <div className="text-xs text-neutral-400">{p.method ? label(p.method) : p.plan_id ? `${label(p.plan_id)} plan` : "Top-up"}</div>
                      </td>
                      <td className={td}>
                        <Pill tone={p.status === "paid" ? "good" : "plain"}>{p.status === "paid" ? "Paid" : "Not paid"}</Pill>
                      </td>
                      <td className={`${td} text-xs text-neutral-400`}>{p.receipt_number ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : (
            <Empty>No payments yet.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
