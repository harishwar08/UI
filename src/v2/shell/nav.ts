import {
  BarChart3,
  BookOpen,
  Boxes,
  CalendarCheck,
  CreditCard,
  FileText,
  Home,
  Megaphone,
  MessageCircle,
  Phone,
  PhoneIncoming,
  PhoneCall,
  Sparkles,
  Users,
  Bot,
  Gauge,
  type LucideIcon,
} from "lucide-react";

export type NavLink = { label: string; href: string; icon: LucideIcon; tag?: "New" | "Beta"; external?: boolean };
export type NavSection = { label: string | null; items: NavLink[]; collapsible?: boolean };

/** The panel's sections, in the reference's order. */
export const NAV: NavSection[] = [
  { label: null, items: [{ label: "Home", href: "/dashboard", icon: Home }] },
  {
    label: "Build",
    items: [
      { label: "Agents", href: "/dashboard/agents", icon: Bot },
      { label: "Knowledge base", href: "/dashboard/knowledge", icon: BookOpen },
      { label: "Integrations", href: "/dashboard/integrations", icon: Boxes },
    ],
  },
  {
    label: "Deploy",
    items: [
      { label: "Phone numbers", href: "/dashboard/numbers", icon: Phone },
      { label: "Inbound calls", href: "/dashboard/inbound", icon: PhoneIncoming },
      { label: "Outbound campaigns", href: "/dashboard/campaigns", icon: Megaphone },
    ],
  },
  {
    label: "Monitor",
    collapsible: true,
    items: [
      { label: "Agent analytics", href: "/dashboard/analytics", icon: BarChart3 },
      { label: "Call logs", href: "/dashboard/analytics/call-logs", icon: PhoneCall },
    ],
  },
  {
    label: "More",
    collapsible: true,
    items: [
      { label: "Usage", href: "/dashboard/usage", icon: Gauge },
      { label: "Pricing", href: "/dashboard/pricing", icon: CreditCard },
      { label: "Documentation", href: "/docs", icon: FileText, external: true },
    ],
  },
];

export const WHATS_NEW: NavLink = { label: "What's new", href: "/dashboard/whats-new", icon: Sparkles, tag: "New" };

/** The rail's product switcher: RepeatFree's other surfaces beside voice agents. */
export const RAIL_PRODUCTS: NavLink[] = [
  { label: "Voice agents", href: "/dashboard", icon: Bot },
  { label: "WhatsApp", href: "/dashboard/whatsapp", icon: MessageCircle },
  { label: "Leads", href: "/dashboard/leads", icon: Users },
  { label: "Appointments", href: "/dashboard/appointments", icon: CalendarCheck },
];

/** The nav link a path belongs to: the longest href that prefixes it. */
export function activeHref(pathname: string): string | null {
  const all = NAV.flatMap((s) => s.items).concat(WHATS_NEW);
  const hits = all.filter((l) => pathname === l.href || (l.href !== "/dashboard" && pathname.startsWith(`${l.href}/`)));
  if (hits.length) return hits.sort((a, b) => b.href.length - a.href.length)[0]!.href;
  return pathname === "/dashboard" ? "/dashboard" : null;
}
