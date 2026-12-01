import Link from "next/link";

import { Empty, PageHeader, Panel, td, th } from "@/components/admin/parts";
import { RequestStatus } from "@/components/admin/RequestStatus";
import { listSetupRequests, REQUEST_STATUSES } from "@/lib/admin/requests";
import { ago, dateTime, label } from "@/lib/admin/format";
import type { SetupRequest } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Setup requests" };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** People who asked for setup on the landing page, to contact and mark off. */
export default async function AdminRequestsPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const status = REQUEST_STATUSES.find((s) => s === query.status) as SetupRequest["status"] | undefined;
  const supabase = createAdminClient();
  if (!supabase) return <Empty>The database isn&apos;t configured on this server.</Empty>;
  const requests = await listSetupRequests(supabase, status);

  return (
    <>
      <PageHeader title="Setup requests" intro="From the setup form on the landing page. Mark each one once you've contacted them." />
      <nav aria-label="Filter requests" className="mb-3 flex flex-wrap gap-1.5">
        {[undefined, ...REQUEST_STATUSES].map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/admin/requests?status=${s}` : "/admin/requests"}
            aria-current={status === s ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 ${
              status === s ? "border-neutral-900 bg-neutral-100 text-neutral-900" : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            {s ? label(s) : "All"}
          </Link>
        ))}
      </nav>
      {requests.length ? (
        <Panel>
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-neutral-800 bg-neutral-800/40">
              <tr>
                <th className={th}>Who</th>
                <th className={th}>Business</th>
                <th className={th}>Wants</th>
                <th className={th}>Notes</th>
                <th className={th}>Asked</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id} className="border-b border-neutral-800/70 last:border-0">
                  <td className={td}>
                    <div className="font-medium">{r.name}</div>
                    <div className="select-all text-xs tabular-nums text-neutral-400">{r.phone}</div>
                    {r.email && <div className="select-all break-all text-xs text-neutral-400">{r.email}</div>}
                  </td>
                  <td className={td}>
                    <div>{r.business_name}</div>
                    <div className="text-xs text-neutral-400">{label(r.business_type)}</div>
                  </td>
                  <td className={`${td} text-neutral-300`}>
                    {r.wants.map(label).join(", ") || "—"}
                    <div className="text-xs text-neutral-400">
                      {r.calls_per_month ? `${r.calls_per_month} calls/month` : ""}
                      {r.languages.length ? ` · ${r.languages.join(", ")}` : ""}
                    </div>
                  </td>
                  <td className={`${td} max-w-xs text-neutral-300`}>{r.notes ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap`} title={dateTime(r.created_at)}>
                    {ago(r.created_at)}
                  </td>
                  <td className={td}>
                    <RequestStatus id={r.id} status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : (
        <Empty>{status ? `No ${status} requests.` : "No setup requests yet."}</Empty>
      )}
    </>
  );
}
