/**
 * What the dashboard's top bar shows: calls going on right now and today's count, the credit
 * balance, notifications, the setup guide and search. Every query is scoped to one business.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { formatRupees, getBalancePaise, isBillingEnforcedFor } from "@/lib/billing/credits";
import { BLOCK_SECONDS, formatTalkTime, rateLabel, tierNameAtRate } from "@/lib/billing/plans";
import { businessRates, stoppedVoice } from "@/lib/billing/rates";
import type { Database } from "@/lib/database.types";
import { istToday } from "@/lib/data/leads";
import { formatPhone } from "@/lib/format";
import { leadSearchFilter } from "@/lib/leads/search";
import { ATTENTION_LIMITS, needsAttention } from "@/lib/studio/attention";

type AdminClient = SupabaseClient<Database>;

/** A placed call still waiting for its result after this long lost its webhook, so it isn't counted as live. */
const LIVE_CALL_MAX_MS = 30 * 60_000;
const NOTICE_DAYS = 7;
const NOTICE_EVENTS = 20;
const SEARCH_LIMIT = 5;

export type CreditLevel = "ok" | "low" | "out";

export type TopBarStatus = {
  /** Calls placed and not yet finished. */
  live: number;
  today: { calls: number; pickedUp: number };
  credits: {
    balance: string;
    /** At the dearest live agent's rate, so it's never more than the owner gets. */
    talkTime: string;
    level: CreditLevel;
    /** The rate talkTime is counted at: "₹8". */
    ratePerMinute: string;
    /** "Natural" when some live agents have a cheaper voice than ratePerMinute, which buys them more. */
    cheaperVoice: string | null;
    /** "Natural Pro" when the balance no longer pays a minute in that voice, though it does in the cheaper one. */
    stoppedVoice: string | null;
    enforced: boolean;
  };
};

export async function topBarStatus(supabase: AdminClient, businessId: string, now = Date.now()): Promise<TopBarStatus> {
  const dayStart = new Date(Date.parse(`${istToday()}T00:00:00+05:30`)).toISOString();
  const attempts = () => supabase.from("call_attempts").select("id", { count: "exact", head: true }).eq("business_id", businessId);
  const [live, today, pickedUp, balance, rates] = await Promise.all([
    attempts().eq("status", "dispatched").gte("created_at", new Date(now - LIVE_CALL_MAX_MS).toISOString()),
    attempts().gte("created_at", dayStart),
    attempts().gte("created_at", dayStart).eq("status", "connected"),
    getBalancePaise(supabase, businessId),
    businessRates(supabase, businessId),
  ]);

  // Whole blocks the balance pays for, as calls are billed, at the dearest voice.
  const blockPaise = (rates.high * BLOCK_SECONDS) / 60;
  const seconds = blockPaise > 0 ? Math.floor(Math.max(0, balance) / blockPaise) * BLOCK_SECONDS : 0;
  // Out when no agent can call: less than a minute even at the cheapest voice.
  const level: CreditLevel = balance < rates.low ? "out" : balance < ATTENTION_LIMITS.lowMinutes * rates.high ? "low" : "ok";

  return {
    live: live.count ?? 0,
    today: { calls: today.count ?? 0, pickedUp: pickedUp.count ?? 0 },
    credits: {
      balance: formatRupees(balance),
      // Seconds only matter while there are few minutes left.
      talkTime: seconds < 600 ? formatTalkTime(seconds) : `${Math.floor(seconds / 60).toLocaleString("en-IN")} min`,
      level,
      ratePerMinute: rateLabel(rates.high),
      cheaperVoice: rates.low < rates.high ? (tierNameAtRate(rates.low) ?? rateLabel(rates.low)) : null,
      stoppedVoice: stoppedVoice(balance, rates),
      enforced: isBillingEnforcedFor(businessId),
    },
  };
}

export type TopBarNotice = {
  key: string;
  tone: "alert" | "info" | "good";
  title: string;
  detail: string;
  href: string;
  /** When it happened; null for something that stands until it's dealt with. */
  at: string | null;
};

type LeadRef = { name: string; phone: string } | null;

function leadName(lead: LeadRef): string {
  if (!lead) return "A lead";
  const name = lead.name.trim();
  return name && name !== "Inbound caller" && name !== "Browser preview" ? name : formatPhone(lead.phone);
}

function shorten(text: string, max = 110): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

const leadHref = (lead: LeadRef) => (lead ? `/dashboard/leads?q=${encodeURIComponent(lead.phone)}` : "/dashboard/leads");

/**
 * What the bell lists: things waiting on the owner (the dashboard's "Needs your attention"),
 * then the last week's news, newest first. Never throws; a check that fails is left out.
 */
export async function topBarNotices(supabase: AdminClient, businessId: string, now = Date.now()): Promise<TopBarNotice[]> {
  const since = new Date(now - NOTICE_DAYS * 86_400_000).toISOString();
  const [attention, calls, inbound, campaigns, credits, balance, rates] = await Promise.all([
    needsAttention(supabase, businessId, new Date(now)),
    supabase
      .from("call_attempts")
      .select("id, lead_id, created_at, outcome, visit_requested, preferred_visit_at, summary, leads(name, phone)")
      .eq("business_id", businessId)
      .gte("created_at", since)
      .or("visit_requested.eq.true,outcome.eq.interested")
      .order("created_at", { ascending: false })
      .limit(NOTICE_EVENTS),
    supabase
      .from("leads")
      .select("id, name, phone, created_at")
      .eq("business_id", businessId)
      .eq("source", "inbound_call")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(NOTICE_EVENTS),
    supabase
      .from("campaigns")
      .select("id, name, completed_at")
      .eq("business_id", businessId)
      .eq("status", "completed")
      .gte("completed_at", since)
      .limit(NOTICE_EVENTS),
    supabase
      .from("credit_ledger")
      .select("id, kind, amount_paise, created_at")
      .eq("business_id", businessId)
      .in("kind", ["topup", "bonus", "signup", "adjustment"])
      .gt("amount_paise", 0)
      .gte("created_at", since)
      .limit(NOTICE_EVENTS),
    getBalancePaise(supabase, businessId).catch(() => null),
    businessRates(supabase, businessId).catch(() => null),
  ]);

  const standing: TopBarNotice[] = [];
  // The dashboard says this in its own banner; the bell carries it to every other page.
  if (isBillingEnforcedFor(businessId) && balance !== null && rates !== null && balance < rates.low) {
    standing.push({
      key: "credit-out",
      tone: "alert",
      title: "Calls have stopped: credits ran out",
      detail: "New leads are saved but not called until you add credits.",
      href: "/dashboard/usage#buy",
      at: null,
    });
  }
  for (const item of attention) {
    standing.push({ key: item.key, tone: item.key === "credit" ? "alert" : "info", title: item.title, detail: item.detail, href: item.href, at: null });
  }

  const events: TopBarNotice[] = [];
  // One notice per lead, the best news first: a visit beats interest, interest beats "they called".
  const seenLeads = new Set<string>();
  for (const call of calls.data ?? []) {
    if (seenLeads.has(call.lead_id)) continue;
    seenLeads.add(call.lead_id);
    const lead = call.leads as unknown as LeadRef;
    const name = leadName(lead);
    if (call.visit_requested) {
      const when = call.preferred_visit_at
        ? new Date(call.preferred_visit_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })
        : null;
      events.push({
        key: `visit-${call.id}`,
        tone: "good",
        title: `${name} asked to visit`,
        detail: when ? `For ${when}.` : "They didn't fix a time; give them a call to set one.",
        href: "/dashboard/appointments",
        at: call.created_at,
      });
    } else {
      events.push({
        key: `interested-${call.id}`,
        tone: "good",
        title: `${name} is interested`,
        detail: call.summary ? shorten(call.summary) : "See what they said on the call.",
        href: leadHref(lead),
        at: call.created_at,
      });
    }
  }
  for (const lead of inbound.data ?? []) {
    if (seenLeads.has(lead.id)) continue;
    events.push({
      key: `inbound-${lead.id}`,
      tone: "info",
      title: `${formatPhone(lead.phone)} called your agent`,
      detail: "An inbound call to your number. See how it went.",
      href: leadHref(lead),
      at: lead.created_at,
    });
  }
  for (const campaign of campaigns.data ?? []) {
    events.push({
      key: `campaign-${campaign.id}`,
      tone: "info",
      title: `${campaign.name} has finished`,
      detail: "Every contact has been called. See who picked up and who was interested.",
      href: `/dashboard/campaigns/${campaign.id}`,
      at: campaign.completed_at,
    });
  }
  for (const entry of credits.data ?? []) {
    events.push({
      key: `credit-${entry.id}`,
      tone: "good",
      title: entry.kind === "signup" ? `${formatRupees(entry.amount_paise)} of free credits to start` : `${formatRupees(entry.amount_paise)} of credits added`,
      detail: entry.kind === "signup" ? "Enough to try your agent on a real call." : "Your balance is up to date.",
      href: "/dashboard/usage",
      at: entry.created_at,
    });
  }
  events.sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!));

  return [...standing, ...events.slice(0, NOTICE_EVENTS)];
}

export type SetupStep = { key: string; label: string; detail: string; href: string; done: boolean };

/** The steps from sign-up to calls going out, each checked against what the business has actually done. */
export async function setupSteps(supabase: AdminClient, businessId: string): Promise<SetupStep[]> {
  const any = async (query: PromiseLike<{ count: number | null }>) => ((await query).count ?? 0) > 0;
  const head = { count: "exact", head: true } as const;

  const [{ data: agents }, documents, training, testCalls, browserTests, realLeads, campaigns, topups] = await Promise.all([
    supabase
      .from("agent_configs")
      .select("ai_employee_id, published_revision")
      .eq("business_id", businessId)
      .order("updated_at", { ascending: false }),
    any(supabase.from("knowledge_documents").select("id", head).eq("business_id", businessId)),
    any(supabase.from("training_items").select("id", head).eq("business_id", businessId)),
    any(supabase.from("studio_test_calls").select("id", head).eq("business_id", businessId).eq("kind", "test_call")),
    any(supabase.from("leads").select("id", head).eq("business_id", businessId).eq("source", "browser_test")),
    any(supabase.from("leads").select("id", head).eq("business_id", businessId).neq("source", "browser_test")),
    any(supabase.from("campaigns").select("id", head).eq("business_id", businessId)),
    any(supabase.from("credit_ledger").select("id", head).eq("business_id", businessId).eq("kind", "topup")),
  ]);

  const first = agents?.[0]?.ai_employee_id;
  const agent = first ? `/dashboard/studio/agents/${first}` : "/dashboard/studio/agents/new";
  return [
    { key: "agent", label: "Make your agent", detail: "Pick a voice and what it calls about.", href: agent, done: Boolean(first) },
    {
      key: "knowledge",
      label: "Teach it your business",
      detail: "Prices, answers to common questions, documents.",
      // Facts and rules are the agent's own, in its Agent Memory in the Studio.
      href: first ? `${agent}?tab=training` : agent,
      done: documents || training,
    },
    { key: "test", label: "Try it yourself", detail: "Chat with it or have it call your phone.", href: agent, done: testCalls || browserTests },
    { key: "live", label: "Go live", detail: "Let it take real calls.", href: agent, done: (agents ?? []).some((a) => a.published_revision > 0) },
    {
      key: "leads",
      label: "Bring in your leads",
      detail: "Connect your ads or lead form, or call a list.",
      href: "/dashboard/integrations",
      done: realLeads || campaigns,
    },
    { key: "credits", label: "Add call credits", detail: "So calls keep going after the free credits.", href: "/dashboard/usage#buy", done: topups },
  ];
}

export type SearchResults = {
  agents: { id: string; name: string }[];
  campaigns: { id: string; name: string; status: string }[];
  leads: { id: string; name: string; phone: string }[];
};

export async function searchWorkspace(supabase: AdminClient, businessId: string, query: string): Promise<SearchResults> {
  const text = query.replace(/[%_\\]/g, " ").trim().slice(0, 60);
  const leadFilter = leadSearchFilter(query);
  const [agents, campaigns, leads] = await Promise.all([
    text.length >= 2
      ? supabase.from("ai_employees").select("id, name").eq("business_id", businessId).ilike("name", `%${text}%`).limit(SEARCH_LIMIT)
      : null,
    text.length >= 2
      ? supabase.from("campaigns").select("id, name, status").eq("business_id", businessId).ilike("name", `%${text}%`).order("created_at", { ascending: false }).limit(SEARCH_LIMIT)
      : null,
    leadFilter
      ? supabase.from("leads").select("id, name, phone").eq("business_id", businessId).or(leadFilter).order("created_at", { ascending: false }).limit(SEARCH_LIMIT)
      : null,
  ]);
  return {
    agents: agents?.data ?? [],
    campaigns: campaigns?.data ?? [],
    leads: (leads?.data ?? []).map((lead) => ({ ...lead, name: leadName(lead) })),
  };
}
