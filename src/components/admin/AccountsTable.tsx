"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import type { AdminAccount } from "@/lib/admin/accounts";
import { day, rupees } from "@/lib/admin/format";

/** The admin's account list, with search and the platform-number switch for each account. */
export function AccountsTable({ initial }: { initial: AdminAccount[] }) {
  const [accounts, setAccounts] = useState(initial);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) => a.businessName.toLowerCase().includes(q) || (a.ownerEmail ?? "").toLowerCase().includes(q));
  }, [accounts, query]);

  async function toggle(account: AdminAccount) {
    const allowed = !account.usesPlatformNumber;
    setSaving(account.businessId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/accounts/${account.businessId}/platform-number`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowed }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't save that just now. Try again.");
      setAccounts((list) => list.map((a) => (a.businessId === account.businessId ? { ...a, usesPlatformNumber: allowed } : a)));
    } catch (err) {
      setError(`${account.businessName}: ${(err as Error).message}`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="admin-search" className="sr-only">
          Search accounts
        </label>
        <input
          id="admin-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by business or email"
          className="w-full max-w-sm rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700"
        />
        <p className="text-sm text-neutral-400">
          {accounts.length} account{accounts.length === 1 ? "" : "s"} · {accounts.filter((a) => a.usesPlatformNumber).length} on the platform number
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-neutral-800 bg-neutral-800/40 text-xs uppercase tracking-wider text-neutral-400">
            <tr>
              <th className="px-4 py-3 font-medium">Business</th>
              <th className="px-4 py-3 font-medium">Joined</th>
              <th className="px-4 py-3 font-medium">Agents live</th>
              <th className="px-4 py-3 font-medium">Own numbers</th>
              <th className="px-4 py-3 font-medium">Balance</th>
              <th className="px-4 py-3 font-medium">Platform number for everything</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.businessId} className="border-b border-neutral-800/70 last:border-0 align-top">
                <td className="px-4 py-3">
                  <Link href={`/admin/accounts/${a.businessId}`} className="font-medium text-neutral-100 underline-offset-2 hover:underline">
                    {a.businessName}
                  </Link>
                  {a.isTest && <span className="ml-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs font-medium text-sky-300">Test</span>}
                  <div className="text-neutral-400">{a.ownerEmail ?? "No owner email"}</div>
                  {a.status !== "active" && <div className="mt-1 text-xs text-amber-300">{a.status}</div>}
                </td>
                <td className="px-4 py-3 tabular-nums text-neutral-300">{day(a.createdAt)}</td>
                <td className="px-4 py-3 tabular-nums text-neutral-300">
                  {a.liveAgents} of {a.agents}
                </td>
                <td className="px-4 py-3 tabular-nums text-neutral-300">{a.ownNumbers}</td>
                <td className={`px-4 py-3 tabular-nums ${a.balancePaise < 0 ? "text-red-300" : "text-neutral-300"}`}>{rupees(a.balancePaise)}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={a.usesPlatformNumber}
                    aria-label={`Platform number for everything: ${a.businessName}`}
                    disabled={saving === a.businessId}
                    onClick={() => toggle(a)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 disabled:opacity-60 ${
                      a.usesPlatformNumber ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-neutral-700 bg-neutral-900 text-neutral-300"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${a.usesPlatformNumber ? "bg-emerald-600" : "bg-neutral-500"}`} />
                    {saving === a.businessId ? "Saving…" : a.usesPlatformNumber ? "On" : "Off · test calls only"}
                  </button>
                </td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                  {accounts.length ? "No account matches that search." : "No accounts yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
