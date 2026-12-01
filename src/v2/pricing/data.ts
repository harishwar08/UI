import { VOICE_TIERS } from "@/lib/billing/plans";

/** The plan cards, copied from the reference with RepeatFree's name. Only Pay As You Go is on sale today. */
export type PlanCard = {
  id: "payg" | "pro" | "growth" | "business" | "enterprise";
  name: string;
  blurb: string;
  price: string | null;
  priceNote?: string;
  cta: string;
  badge?: { label: string; tone: "muted" | "brand" };
  includesTitle: string;
  includes: string[];
};

export const PLAN_CARDS: PlanCard[] = [
  {
    id: "payg",
    name: "Pay As You Go",
    blurb: "Explore RepeatFree's models and agents.",
    price: null,
    cta: "Add credits",
    includesTitle: "Includes",
    includes: ["Pay per minute, no commitment", "Calls, telephony & numbers", "Credits never expire", "Top up credits anytime"],
  },
  {
    id: "pro",
    name: "Pro",
    blurb: "For individuals with regular usage.",
    price: "₹9,999",
    priceNote: "/ month",
    cta: "Upgrade to Pro",
    badge: { label: "Most popular", tone: "muted" },
    includesTitle: "Everything on Pay as you go",
    includes: ["9,999 credits included", "Lower per-minute rates", "Higher call limits for regular usage", "Upgrade anytime"],
  },
  {
    id: "growth",
    name: "Growth",
    blurb: "For professionals running production workloads.",
    price: "₹49,999",
    priceNote: "/ month",
    cta: "Upgrade to Growth",
    badge: { label: "Best value", tone: "brand" },
    includesTitle: "Everything on Pro",
    includes: ["49,999 credits included", "Better rates at higher call volume", "More concurrent calls", "Priority support"],
  },
  {
    id: "business",
    name: "Business",
    blurb: "For teams scaling their usage.",
    price: "₹1,99,999",
    priceNote: "/ month",
    cta: "Upgrade to Business",
    includesTitle: "Everything on Growth",
    includes: ["1,99,999 credits included", "Best public per-minute rates", "For sustained call volume", "Priority support"],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    blurb: "For organizations with high-volume needs.",
    price: "Custom pricing",
    cta: "Contact Sales",
    includesTitle: "Everything on Business",
    includes: ["Workflows & custom authoring", "Custom concurrency", "Forward deployed engineering*"],
  },
];

export const RATE_COLUMNS = ["Pay As You Go", "Pro", "Growth", "Business"];

export type RateRow = { service: string; unit: string; price: string };
export type RateSection = { title: string; rows: RateRow[] };

/** "₹5.50" */
const perMinute = (paise: number) => `₹${(paise / 100).toFixed(2).replace(/\.00$/, "")}`;

/**
 * The Voice Agents tab, laid out as the reference. Talk time uses RepeatFree's real per-minute rates
 * (one per voice tier; every plan pays the same today) and the number rent is the real monthly rent.
 */
export function voiceAgentRates(numberRentPaise: number): RateSection[] {
  return [
    { title: "Simulate", rows: [{ service: "Simulate Test Runs", unit: "per run", price: "₹2" }] },
    {
      title: "Usage (Actual Minutes)",
      rows: [
        { service: `Voice Agent (${VOICE_TIERS.natural.name} voice)`, unit: "per minute", price: perMinute(VOICE_TIERS.natural.ratePaise) },
        { service: `Voice Agent (${VOICE_TIERS.natural_pro.name} voice)`, unit: "per minute", price: perMinute(VOICE_TIERS.natural_pro.ratePaise) },
      ],
    },
    {
      title: "Call Forwarding",
      rows: [
        { service: "Call forwarding to PSTN - 30s pulses", unit: "per pulse", price: "₹0.4" },
        { service: "Call forwarding to SIP destination - 30s pulses", unit: "per pulse", price: "₹0.35" },
      ],
    },
    { title: "Phone number rental", rows: [{ service: "Phone number rental", unit: "per month", price: perMinute(numberRentPaise) }] },
  ];
}

export const RATE_TABS = [
  { value: "document-ai", label: "Document AI" },
  { value: "content-studio", label: "Content Studio" },
  { value: "voice-agents", label: "Voice Agents" },
  { value: "api", label: "RepeatFree API" },
  { value: "token-factory", label: "Token Factory" },
] as const;
export type RateTab = (typeof RATE_TABS)[number]["value"];
