/**
 * PREVIEW ONLY. The demo business ui-v2 shows in preview mode: Sri Mobile, its agent Priya, leads,
 * calls with transcripts, a campaign, credits and a phone number. Fake names and +91 98xxx numbers.
 * Add rows here to see more on a page; the shapes follow src/lib/database.types.ts.
 */
import { DEFAULT_AGENT_CONFIG, type AgentConfig } from "@/lib/studio/agent-config";

import type { Row } from "./fake-db";

export const PREVIEW_USER = {
  id: "0d000000-0000-4000-8000-000000000001",
  email: "ravi@srimobile.in",
  full_name: "Ravi Kumar",
};

const BUSINESS_ID = "0b000000-0000-4000-8000-000000000001";
const AGENT_ID = "0a000000-0000-4000-8000-000000000001";
const CAMPAIGN_ID = "0c000000-0000-4000-8000-000000000001";

/** A fixed UUID per demo row: the kind's two hex digits, then the row number. */
const previewId = (kind: string, n: number) => `${kind}000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const daysAgo = (d: number) => minutesAgo(d * 24 * 60);

const LEADS = [
  { name: "Suresh Reddy", phone: "+919800000101", enquiry: "Samsung Galaxy S26 price and EMI", status: "converted", outcome: "interested", source: "meta_ad", ago: 35 },
  { name: "Lakshmi Devi", phone: "+919800000102", enquiry: "iPhone 17 exchange offer", status: "contacted", outcome: "callback_requested", source: "website", ago: 90 },
  { name: "Anil Varma", phone: "+919800000103", enquiry: "Redmi Note budget phone", status: "contacted", outcome: "not_interested", source: "campaign", ago: 200 },
  { name: "Padma Rao", phone: "+919800000104", enquiry: "Screen repair for OnePlus", status: "unreachable", outcome: "no_answer", source: "meta_ad", ago: 600 },
  { name: "Kiran Kumar", phone: "+919800000105", enquiry: "Vivo V40 colours in stock", status: "contacted", outcome: "interested", source: "website", ago: 1500 },
  { name: "Sravani", phone: "+919800000106", enquiry: "Accessories bulk order", status: "new", outcome: null, source: "manual", ago: 10 },
  { name: "Mahesh Babu G", phone: "+919800000107", enquiry: "Wrong number", status: "closed", outcome: "wrong_number", source: "campaign", ago: 3000 },
  { name: "Divya Sri", phone: "+919800000108", enquiry: "Store timings and location", status: "contacted", outcome: "unclear", source: "inbound_call", ago: 4300 },
] as const;

const PRIYA_CONFIG: AgentConfig = {
  ...DEFAULT_AGENT_CONFIG,
  identity: { name: "Priya", role: "Sales and support at Sri Mobile", about: "Answers phone and price questions and books store visits." },
  languages: { main: "te", extra: ["en"] },
  script: {
    ...DEFAULT_AGENT_CONFIG.script,
    welcome: "నమస్తే! Sri Mobile నుంచి Priya మాట్లాడుతున్నాను. ఎలా help చేయగలను?",
    behaviour: "Warm and brief. Speak Telugu with English product names. Never promise a price that isn't in the price list.",
    flow: "Greet, find out which phone they want, give the price and EMI, offer a store visit, confirm a time and send the location on WhatsApp.",
    faqs: [{ question: "What are your store timings?", answer: "10 am to 9 pm, every day." }],
  },
};

const TRANSCRIPT = [
  { role: "agent", en_text: "నమస్తే! Sri Mobile నుంచి Priya మాట్లాడుతున్నాను. మీరు Galaxy S26 గురించి enquiry చేశారు కదా?", start: 0.4, end: 4.8, english: "Hello! This is Priya from Sri Mobile. You asked about the Galaxy S26, right?" },
  { role: "user", en_text: "అవును, price ఎంత? EMI ఉందా?", start: 5.6, end: 7.9, english: "Yes, what's the price? Is there EMI?" },
  { role: "agent", en_text: "Price 79,999 అండి. No-cost EMI 6 months వరకు ఉంది, నెలకి సుమారు 13,300.", start: 8.7, end: 14.2, english: "It's 79,999. No-cost EMI is available up to 6 months, about 13,300 a month." },
  { role: "user", en_text: "సరే, రేపు store కి వస్తాను.", start: 15.0, end: 16.9, english: "Okay, I'll come to the store tomorrow." },
  { role: "agent", en_text: "Super! రేపు సాయంత్రం 5 గంటలకి book చేస్తున్నాను. WhatsApp లో location పంపిస్తాను.", start: 17.6, end: 22.4, english: "Great! I'm booking you for 5 pm tomorrow. I'll send the location on WhatsApp." },
];

function leadRows(): Row[] {
  return LEADS.map((lead, i) => ({
    id: previewId("1e", i + 1),
    business_id: BUSINESS_ID,
    ai_employee_id: AGENT_ID,
    name: lead.name,
    phone: lead.phone,
    email: null,
    enquiry: lead.enquiry,
    source: lead.source,
    utm: {},
    ip_hash: null,
    external_id: null,
    status: lead.status,
    callback_at: lead.outcome === "callback_requested" ? minutesAgo(-24 * 60) : null,
    callback_status: lead.outcome === "callback_requested" ? "scheduled" : null,
    waiting_for_line: false,
    created_at: minutesAgo(lead.ago + 2),
    updated_at: minutesAgo(lead.ago),
  }));
}

function callRows(): Row[] {
  return LEADS.flatMap((lead, i) => {
    if (!lead.outcome) return [];
    const answered = lead.outcome !== "no_answer";
    const seconds = answered ? 45 + i * 17 : 0;
    return [{
      id: previewId("ca", i + 1),
      lead_id: previewId("1e", i + 1),
      business_id: BUSINESS_ID,
      attempt_id: previewId("a7", i + 1),
      interaction_id: null,
      status: answered ? "connected" : "no_answer",
      duration: seconds,
      failure_reason: null,
      transcript: answered ? TRANSCRIPT : null,
      final_variables: {},
      summary: answered ? `${lead.name.split(" ")[0]} asked about: ${lead.enquiry}. Priya answered and noted the next step.` : null,
      visit_requested: lead.outcome === "interested",
      preferred_visit_at: lead.outcome === "interested" ? minutesAgo(-26 * 60) : null,
      outcome: lead.outcome,
      sentiment: lead.outcome === "interested" ? "positive" : lead.outcome === "not_interested" ? "negative" : "neutral",
      unanswered_questions: i === 2 ? ["Do you deliver to Kukatpally?"] : [],
      topics: ["price", "emi"],
      captured: answered ? [{ key: "budget", label: "Budget", value: "₹80,000" }] : [],
      billed_minutes: Math.ceil(seconds / 60),
      billed_seconds: Math.ceil(seconds / 10) * 10,
      charge_paise: Math.ceil(seconds / 10) * 92,
      call_details: null,
      whatsapp_requested: lead.outcome === "interested",
      whatsapp_request: null,
      quality: null,
      voice_id: null,
      rate_per_minute_paise: 550,
      phone_number_id: "0f000000-0000-4000-8000-000000000001",
      created_at: minutesAgo(lead.ago),
      updated_at: minutesAgo(lead.ago),
    }];
  });
}

export function previewTables(): Record<string, Row[]> {
  const business = {
    id: BUSINESS_ID,
    name: "Sri Mobile",
    industry: "mobile_retail",
    phone: "+919800000100",
    email: "hello@srimobile.in",
    timezone: "Asia/Kolkata",
    status: "active",
    rate_per_minute_paise: 550,
    address: "Shop 12, Ameerpet, Hyderabad",
    gst_number: null,
    website: "https://srimobile.in",
    founded_year: 2016,
    employee_count: "11-50",
    description: "Phones, accessories and repairs in Ameerpet.",
    account_type: "self_serve",
    uses_platform_number: true,
    created_at: daysAgo(40),
    updated_at: daysAgo(1),
  };

  return {
    profiles: [{
      id: PREVIEW_USER.id,
      email: PREVIEW_USER.email,
      full_name: PREVIEW_USER.full_name,
      platform_role: "business_owner",
      user_type: "business_owner",
      user_type_other: null,
      created_at: daysAgo(40),
      updated_at: daysAgo(1),
    }],
    businesses: [business],
    business_members: [{ id: "0e000000-0000-4000-8000-000000000001", business_id: BUSINESS_ID, user_id: PREVIEW_USER.id, role: "owner", created_at: daysAgo(40) }],
    ai_employees: [{
      id: AGENT_ID,
      business_id: BUSINESS_ID,
      name: "Priya",
      description: "Sales and support agent for Sri Mobile, in Telugu and English",
      status: "live",
      current_version_id: null,
      capture_fields: [],
      agent_settings: {},
      agent_tests: [],
      cartesia_agent_id: null,
      agent_training: null,
      whatsapp_settings: {},
      quality_criteria: {},
      created_at: daysAgo(39),
      updated_at: daysAgo(2),
    }],
    leads: leadRows(),
    call_attempts: callRows(),
    campaigns: [{
      id: CAMPAIGN_ID,
      business_id: BUSINESS_ID,
      ai_employee_id: AGENT_ID,
      name: "Diwali offers follow-up",
      status: "running",
      max_concurrent: 2,
      window_start: "10:00",
      window_end: "19:00",
      time_zone: "Asia/Kolkata",
      max_attempts: 2,
      retry_after_minutes: 120,
      created_by: PREVIEW_USER.id,
      started_at: daysAgo(2),
      completed_at: null,
      created_at: daysAgo(3),
      updated_at: daysAgo(1),
    }],
    campaign_contacts: LEADS.slice(0, 5).map((lead, i) => ({
      id: previewId("cc", i + 1),
      campaign_id: CAMPAIGN_ID,
      business_id: BUSINESS_ID,
      name: lead.name,
      phone: lead.phone,
      notes: null,
      status: i < 3 ? "completed" : i === 3 ? "unreachable" : "queued",
      attempts: i < 4 ? 1 : 0,
      next_attempt_at: minutesAgo(-30),
      lead_id: previewId("1e", i + 1),
      last_call_status: i < 3 ? "connected" : null,
      last_error: null,
      created_at: daysAgo(3),
      updated_at: daysAgo(1),
    })),
    credit_ledger: [
      { id: previewId("1d", 1), business_id: BUSINESS_ID, kind: "signup", amount_paise: 2000, call_attempt_id: null, ref: `signup:${BUSINESS_ID}`, payment_id: null, note: null, created_by: null, created_at: daysAgo(40) },
      { id: previewId("1d", 2), business_id: BUSINESS_ID, kind: "topup", amount_paise: 200000, call_attempt_id: null, ref: null, payment_id: null, note: "Paid by UPI", created_by: null, created_at: daysAgo(20) },
      { id: previewId("1d", 3), business_id: BUSINESS_ID, kind: "call_charge", amount_paise: -1840, call_attempt_id: previewId("ca", 1), ref: null, payment_id: null, note: null, created_by: null, created_at: minutesAgo(35) },
    ],
    // Priya's Studio draft, the same as what's live, so the Studio editor opens on her.
    agent_configs: [{
      ai_employee_id: AGENT_ID,
      business_id: BUSINESS_ID,
      owned_by_platform: true,
      draft: PRIYA_CONFIG,
      published: PRIYA_CONFIG,
      draft_revision: 3,
      published_revision: 3,
      has_unpublished_changes: false,
      published_at: daysAgo(2),
      provider: "cartesia",
      provider_agent_id: null,
      preview_agent_id: null,
      provider_version_id: null,
      published_hash: null,
      checks: [],
      drift: null,
      drift_checked_at: null,
      runtime: "engine",
      updated_by: PREVIEW_USER.id,
      created_at: daysAgo(39),
      updated_at: daysAgo(2),
    }],
    business_balances: [{ business_id: BUSINESS_ID, balance_paise: 200160 }],
    phone_numbers: [{
      id: "0f000000-0000-4000-8000-000000000001",
      business_id: BUSINESS_ID,
      number: "+914000000100",
      source: "bought",
      provider: "vobiz",
      sip_address: "preview.sip.local",
      sip_username: null,
      sip_password: null,
      sip_transport: "tcp",
      channels: 2,
      ai_employee_id: AGENT_ID,
      livekit_trunk_id: null,
      status: "active",
      test_status: "passed",
      test_call_id: null,
      test_error: null,
      tested_at: daysAgo(10),
      monthly_rent_paise: 50000,
      next_rent_at: daysAgo(-20),
      rent_ends_at: null,
      incoming_on: true,
      last_used_at: minutesAgo(35),
      created_by: PREVIEW_USER.id,
      created_at: daysAgo(10),
      updated_at: daysAgo(1),
    }],
  };
}
