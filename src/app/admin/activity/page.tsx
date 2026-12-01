import Link from "next/link";

import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { CallTable } from "@/components/admin/CallTable";
import { Empty, PageHeader, Panel, Pill, Section, td, th } from "@/components/admin/parts";
import { listCalls, listFailures, listTestCalls, type CallFilter } from "@/lib/admin/activity";
import { dateTime, duration, label, rupees } from "@/lib/admin/format";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Activity" };

const FILTERS: { id: CallFilter; label: string }[] = [
  { id: "all", label: "All calls" },
  { id: "live", label: "In progress" },
  { id: "connected", label: "Answered" },
  { id: "no_answer", label: "No answer" },
  { id: "failed", label: "Failed" },
];

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Calls, test calls and refusals across every account, newest first. */
export default async function AdminActivityPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const filter = (FILTERS.find((f) => f.id === query.filter)?.id ?? "all") as CallFilter;
  const supabase = createAdminClient();
  if (!supabase) return <Empty>The database isn&apos;t configured on this server.</Empty>;
  const [calls, failures, tests] = await Promise.all([listCalls(supabase, { filter, limit: 75 }), listFailures(supabase, { limit: 25 }), listTestCalls(supabase, { limit: 20 })]);

  return (
    <>
      <PageHeader title="Activity" intro="Every account's calls as they happen. Click a call to read its summary and transcript." aside={<AutoRefresh seconds={15} />} />

      <nav aria-label="Filter calls" className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id === "all" ? "/admin/activity" : `/admin/activity?filter=${f.id}`}
            aria-current={filter === f.id ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 ${
              filter === f.id ? "border-neutral-900 bg-neutral-100 text-neutral-900" : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <CallTable calls={calls} />

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Calls refused before dialling">
          <div id="failures" className="scroll-mt-24">
            {failures.length ? (
              <ul className="grid gap-2">
                {failures.map((f) => (
                  <li key={f.id} className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <Pill tone="warn">{label(f.reason)}</Pill>
                        <Link href={`/admin/accounts/${f.businessId}`} className="font-medium underline-offset-2 hover:underline">
                          {f.businessName}
                        </Link>
                      </span>
                      <span className="text-xs text-neutral-400">{dateTime(f.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-neutral-300">{f.message}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No calls were refused.</Empty>
            )}
          </div>
        </Section>
        <Section title="Test calls (Call my phone)">
          {tests.length ? (
            <Panel>
              <table className="w-full text-sm">
                <thead className="border-b border-neutral-800 bg-neutral-800/40">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>Account</th>
                    <th className={th}>Length</th>
                    <th className={th}>Charged</th>
                  </tr>
                </thead>
                <tbody>
                  {tests.map((t) => (
                    <tr key={t.id} className="border-b border-neutral-800/70 last:border-0">
                      <td className={`${td} whitespace-nowrap`}>{dateTime(t.createdAt)}</td>
                      <td className={td}>
                        <Link href={`/admin/accounts/${t.businessId}`} className="font-medium underline-offset-2 hover:underline">
                          {t.businessName}
                        </Link>
                        <div className="text-xs text-neutral-400 tabular-nums">{t.phone}</div>
                      </td>
                      <td className={`${td} tabular-nums`}>{t.billed ? duration(t.seconds) : "In progress or not settled"}</td>
                      <td className={`${td} tabular-nums`}>{t.billed ? rupees(t.chargePaise) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : (
            <Empty>No test calls yet.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
