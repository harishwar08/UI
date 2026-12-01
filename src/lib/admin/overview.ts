/**
 * The admin Overview: what is happening across the platform right now and today, and what needs
 * the admin's attention. Read on the service role from the tables the product already writes.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { istDayStart, istMonthStart, minutesAgo } from "@/lib/admin/time";
import { platformLines } from "@/lib/studio/test-line";

type AdminClient = SupabaseClient<Database>;

// A dispatched call that never reported back stops counting as live after this.
const LIVE_CALL_MINUTES = 30;
// A worker that sent no heartbeat for this long counts as gone (it sleeps between calls on LiveKit's free plan).
const WORKER_SEEN_MINUTES = 2;

export type Overview = {
  accounts: { total: number; newThisWeek: number; withLiveAgents: number; onPlatformNumber: number };
  now: { liveCalls: number; liveTestCalls: number; platformLines: number; runningCampaigns: number; queuedContacts: number; workers: number; workerCalls: number; workerCapacity: number };
  today: { calls: number; answered: number; noAnswer: number; failed: number; talkSeconds: number; chargedPaise: number; testCalls: number; failures: number; newLeads: number };
  month: { paidPaise: number; payments: number };
  attention: {
    negativeBalances: { businessId: string; name: string; balancePaise: number }[];
    failuresByReason: { reason: string; count: number; lastMessage: string }[];
    engineMoves: number;
    newSetupRequests: number;
    stuckContacts: number;
  };
};

async function count(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count: n } = await query;
  return n ?? 0;
}

export async function readOverview(supabase: AdminClient, now = new Date()): Promise<Overview> {
  const today = istDayStart(now);
  const month = istMonthStart(now);
  const weekAgo = minutesAgo(7 * 24 * 60, now);

  const [businesses, configs, balances, todayCalls, liveCalls, testToday, failuresToday, workers, engineMoves, paid] = await Promise.all([
    supabase.from("businesses").select("id, name, created_at, uses_platform_number"),
    supabase.from("agent_configs").select("business_id").not("published_at", "is", null),
    supabase.from("business_balances").select("business_id, balance_paise"),
    supabase.from("call_attempts").select("status, duration, charge_paise").gte("created_at", today).limit(5000),
    count(supabase.from("call_attempts").select("id", { count: "exact", head: true }).eq("status", "dispatched").gte("created_at", minutesAgo(LIVE_CALL_MINUTES, now))),
    supabase.from("studio_test_calls").select("kind, billed_at, created_at, engine_state").eq("kind", "test_call").gte("created_at", today).limit(2000),
    supabase.from("call_failures").select("reason, message, created_at").gte("created_at", minutesAgo(24 * 60, now)).order("created_at", { ascending: false }).limit(500),
    supabase.from("engine_heartbeats").select("calls, capacity, seen_at").gte("seen_at", minutesAgo(WORKER_SEEN_MINUTES, now)),
    count(supabase.from("engine_events").select("id", { count: "exact", head: true }).eq("kind", "moved_to_cartesia").gte("created_at", minutesAgo(24 * 60, now))),
    supabase.from("payments").select("amount_paise").eq("status", "paid").gte("paid_at", month),
  ]);

  const [runningCampaigns, queuedContacts, stuckContacts, newLeads, newSetupRequests] = await Promise.all([
    count(supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "running")),
    count(supabase.from("campaign_contacts").select("id", { count: "exact", head: true }).eq("status", "queued")),
    // Marked calling but not touched for over half an hour: a call whose result never came in.
    count(supabase.from("campaign_contacts").select("id", { count: "exact", head: true }).eq("status", "calling").lt("updated_at", minutesAgo(LIVE_CALL_MINUTES, now))),
    count(supabase.from("leads").select("id", { count: "exact", head: true }).gte("created_at", today)),
    count(supabase.from("setup_requests").select("id", { count: "exact", head: true }).eq("status", "new")),
  ]);

  const rows = businesses.data ?? [];
  const nameOf = new Map(rows.map((b) => [b.id, b.name]));
  const calls = todayCalls.data ?? [];
  const tests = testToday.data ?? [];
  const liveTestCalls = tests.filter((t) => !t.billed_at && t.created_at >= minutesAgo(10, now)).length;

  const byReason = new Map<string, { count: number; lastMessage: string }>();
  for (const f of failuresToday.data ?? []) {
    const entry = byReason.get(f.reason);
    if (entry) entry.count += 1;
    else byReason.set(f.reason, { count: 1, lastMessage: f.message });
  }

  const heartbeats = workers.data ?? [];
  return {
    accounts: {
      total: rows.length,
      newThisWeek: rows.filter((b) => b.created_at >= weekAgo).length,
      withLiveAgents: new Set((configs.data ?? []).map((c) => c.business_id)).size,
      onPlatformNumber: rows.filter((b) => b.uses_platform_number).length,
    },
    now: {
      liveCalls,
      liveTestCalls,
      platformLines: platformLines(),
      runningCampaigns,
      queuedContacts,
      workers: heartbeats.length,
      workerCalls: heartbeats.reduce((n, w) => n + w.calls, 0),
      workerCapacity: heartbeats.reduce((n, w) => n + w.capacity, 0),
    },
    today: {
      calls: calls.length,
      answered: calls.filter((c) => c.status === "connected").length,
      noAnswer: calls.filter((c) => c.status === "no_answer" || c.status === "busy").length,
      failed: calls.filter((c) => c.status === "failed").length,
      talkSeconds: calls.reduce((n, c) => n + (c.status === "connected" ? (c.duration ?? 0) : 0), 0),
      chargedPaise: calls.reduce((n, c) => n + (c.charge_paise ?? 0), 0),
      testCalls: tests.length,
      failures: (failuresToday.data ?? []).filter((f) => f.created_at >= today).length,
      newLeads,
    },
    month: { paidPaise: (paid.data ?? []).reduce((n, p) => n + p.amount_paise, 0), payments: (paid.data ?? []).length },
    attention: {
      negativeBalances: (balances.data ?? [])
        .filter((b) => b.balance_paise < 0 && nameOf.has(b.business_id))
        .sort((a, b) => a.balance_paise - b.balance_paise)
        .map((b) => ({ businessId: b.business_id, name: nameOf.get(b.business_id)!, balancePaise: b.balance_paise })),
      failuresByReason: [...byReason].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.count - a.count),
      engineMoves,
      newSetupRequests,
      stuckContacts,
    },
  };
}

/** The newest accounts, for the Overview. */
export async function recentSignups(supabase: AdminClient, limit = 6) {
  const { data } = await supabase.from("businesses").select("id, name, industry, created_at").order("created_at", { ascending: false }).limit(limit);
  return data ?? [];
}
