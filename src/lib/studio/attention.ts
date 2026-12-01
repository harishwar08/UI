/**
 * What needs the owner on the dashboard (Phase 9.5): an agent not yet taking calls or with
 * changes waiting to go live, suggestions from real calls waiting for a look, an agent whose calls
 * scored clearly worse this week, and call credits about to run out. Each check stands alone: one
 * that can't be read is left out rather than hiding the others.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { formatRupees, getBalancePaise, isBillingEnforcedFor } from "@/lib/billing/credits";
import { rateLabel, tierNameAtRate } from "@/lib/billing/plans";
import { businessRates, stoppedVoice } from "@/lib/billing/rates";
import type { Database } from "@/lib/database.types";
import { listStudioAgents } from "@/lib/studio/load";
import { qualityTrend } from "@/lib/studio/quality";

type AdminClient = SupabaseClient<Database>;

export type AttentionItem = { key: string; title: string; detail: string; href: string; action: string };

export const ATTENTION_LIMITS = {
  // A drop smaller than this, or over fewer calls a week, is noise.
  scoreDrop: 10,
  weekCalls: 5,
  // Minutes of calls left that count as running low.
  lowMinutes: 10,
  agents: 10,
  suggestions: 500,
} as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function settled<T>(check: Promise<T>, what: string): Promise<T | null> {
  try {
    return await check;
  } catch (err) {
    console.warn(`[Needs attention] ${what} left out:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function waitingSuggestions(supabase: AdminClient, businessId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("training_suggestions")
    .select("ai_employee_id")
    .eq("business_id", businessId)
    .eq("status", "pending")
    .limit(ATTENTION_LIMITS.suggestions);
  if (error) throw new Error(error.message);
  const counts = new Map<string, number>();
  for (const row of data ?? []) counts.set(row.ai_employee_id, (counts.get(row.ai_employee_id) ?? 0) + 1);
  return counts;
}

async function lowCredit(supabase: AdminClient, businessId: string): Promise<AttentionItem | null> {
  if (!isBillingEnforcedFor(businessId)) return null;
  const [balance, rates] = await Promise.all([getBalancePaise(supabase, businessId), businessRates(supabase, businessId)]);
  const { low, high } = rates;
  // Below a minute at the cheapest voice the dashboard's out-of-credit notice already says calls have stopped.
  if (low <= 0 || balance < low || balance >= ATTENTION_LIMITS.lowMinutes * high) return null;
  // Enough for a minute in a Natural voice but not in Natural Pro: those agents have stopped already.
  const stopped = stoppedVoice(balance, rates);
  if (stopped) {
    return {
      key: "credit",
      title: `Agents with a ${stopped} voice have stopped calling`,
      detail: `${formatRupees(balance)} is less than a minute at ${rateLabel(high)}, so their new leads are saved but not called. Agents with a ${tierNameAtRate(low) ?? rateLabel(low)} voice have about ${plural(Math.floor(balance / low), "minute")} left.`,
      href: "/dashboard/usage#buy",
      action: "Buy credits",
    };
  }
  // Counted at the dearest voice, so it's never more than the owner gets.
  return {
    key: "credit",
    title: "Call credits are running low",
    detail: `About ${plural(Math.floor(balance / high), "minute")} of calls left. When they run out, new leads are saved but not called.`,
    href: "/dashboard/usage",
    action: "See usage",
  };
}

/** The business's items, most pressing first. Never throws. */
export async function needsAttention(supabase: AdminClient, businessId: string, now = new Date()): Promise<AttentionItem[]> {
  const [agents, suggestions, credit] = await Promise.all([
    settled(listStudioAgents(supabase, businessId), "Agents"),
    settled(waitingSuggestions(supabase, businessId), "Suggestions"),
    settled(lowCredit(supabase, businessId), "Credit"),
  ]);
  const shown = (agents ?? []).slice(0, ATTENTION_LIMITS.agents);
  const editor = (id: string, tab?: string) => `/dashboard/studio/agents/${id}${tab ? `?tab=${tab}` : ""}`;

  const trends = await Promise.all(
    shown.map((agent) => (agent.published ? settled(qualityTrend(supabase, businessId, agent.id, now), `${agent.name}'s quality`) : null))
  );

  const items: AttentionItem[] = credit ? [credit] : [];
  shown.forEach((agent, i) => {
    const trend = trends[i];
    const { thisWeek, lastWeek } = trend ?? { thisWeek: null, lastWeek: null };
    if (
      thisWeek?.score != null &&
      lastWeek?.score != null &&
      thisWeek.calls >= ATTENTION_LIMITS.weekCalls &&
      lastWeek.calls >= ATTENTION_LIMITS.weekCalls &&
      lastWeek.score - thisWeek.score >= ATTENTION_LIMITS.scoreDrop
    ) {
      items.push({
        key: `quality-${agent.id}`,
        title: `${agent.name}'s calls scored lower this week`,
        detail: `${thisWeek.score}% over ${plural(thisWeek.calls, "call")}, against ${lastWeek.score}% the week before. See which points it missed.`,
        href: editor(agent.id),
        action: "See call quality",
      });
    }
  });
  for (const agent of shown) {
    if (!agent.published && !agent.liveFromBefore) {
      items.push({
        key: `publish-${agent.id}`,
        title: `${agent.name} isn't taking calls yet`,
        detail: "Take it live once it's ready, and it starts calling your leads.",
        href: editor(agent.id),
        action: "Open agent",
      });
    } else if (agent.unpublishedChanges) {
      items.push({
        key: `changes-${agent.id}`,
        title: `${agent.name} has changes that aren't live`,
        detail: agent.liveFromBefore
          ? "Calls use its earlier script until you go live."
          : "Calls use the live version until these changes go live.",
        href: editor(agent.id),
        action: "Review and go live",
      });
    }
  }
  for (const agent of shown) {
    const waiting = suggestions?.get(agent.id) ?? 0;
    if (!waiting) continue;
    items.push({
      key: `suggestions-${agent.id}`,
      title: `${plural(waiting, "suggestion")} from ${agent.name}'s calls`,
      detail: "Moments on real calls it could have handled better. Each takes a minute to teach.",
      href: editor(agent.id, "training"),
      action: "Review",
    });
  }
  return items;
}
