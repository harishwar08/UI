import {
  BadgeIndianRupee,
  CalendarClock,
  CarFront,
  GraduationCap,
  HeartPulse,
  Home,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

export type TemplateCategory = "collections" | "reminder" | "recovery" | "lead";

export type AgentTemplate = {
  id: string;
  name: string;
  summary: string;
  scenario: string;
  category: TemplateCategory;
  icon: LucideIcon;
  tint: string;
  calls: string;
  greeting: string;
  languages: string[];
};

export const TEMPLATE_FILTERS: { value: "all" | TemplateCategory; label: string }[] = [
  { value: "all", label: "All" },
  { value: "collections", label: "Collections" },
  { value: "reminder", label: "Reminder" },
  { value: "recovery", label: "Recovery" },
  { value: "lead", label: "Lead qualification" },
];

const BLUE = "bg-[#e8eefd] text-[#1d4fd8]";
const GREEN = "bg-[#e7f5ec] text-[#1f8a4c]";
const AMBER = "bg-[#fdf3e2] text-[#a76100]";

/** Starting points for a new agent, written for Indian small businesses calling in Telugu and English. */
export const TEMPLATES: AgentTemplate[] = [
  {
    id: "appointments",
    name: "Appointment booking",
    summary: "Books, moves and confirms appointments for clinics and salons, in Telugu or English.",
    scenario: "A patient calls to book or change a visit. The agent checks the free slots, confirms one, and sends the time on WhatsApp.",
    category: "reminder",
    icon: CalendarClock,
    tint: BLUE,
    calls: "18k+ calls",
    greeting: "నమస్తే! Clinic నుంచి మాట్లాడుతున్నాను. Appointment book చేయాలా, మార్చాలా?",
    languages: ["Telugu", "English"],
  },
  {
    id: "store-visit",
    name: "Store visit booking",
    summary: "Answers price and EMI questions for phones and electronics, then books a store visit.",
    scenario: "A lead from an ad asks about a phone. The agent gives the price and EMI, offers a visit, and confirms a time.",
    category: "lead",
    icon: Smartphone,
    tint: GREEN,
    calls: "42k+ calls",
    greeting: "నమస్తే! మీరు phone గురించి enquiry చేశారు. ఏ model చూస్తున్నారు?",
    languages: ["Telugu", "English", "Hindi"],
  },
  {
    id: "emi",
    name: "EMI collection",
    summary: "Reminds customers of a due EMI, takes a promise-to-pay date and shares the payment link.",
    scenario: "A loan EMI is due in three days. The agent reminds the customer, notes when they'll pay, and sends the UPI link.",
    category: "collections",
    icon: BadgeIndianRupee,
    tint: BLUE,
    calls: "65k+ calls",
    greeting: "నమస్తే, మీ EMI ఈ నెల 5వ తేదీకి due ఉంది. ఆ రోజు pay చేయగలరా?",
    languages: ["Telugu", "Hindi", "English"],
  },
  {
    id: "real-estate",
    name: "Real estate lead qualification",
    summary: "Turns property enquiries into qualified, booked site visits.",
    scenario: "A buyer enquires about a flat. The agent asks budget, location and timeline, and books a site visit.",
    category: "lead",
    icon: Home,
    tint: AMBER,
    calls: "23k+ calls",
    greeting: "నమస్తే! మీరు 2BHK flat గురించి అడిగారు. మీ budget ఎంత అనుకుంటున్నారు?",
    languages: ["Telugu", "English"],
  },
  {
    id: "cart",
    name: "Cart recovery",
    summary: "Calls shoppers who left items in their cart and helps them finish the order.",
    scenario: "A shopper left a cart an hour ago. The agent asks what stopped them, answers it, and sends a checkout link.",
    category: "recovery",
    icon: ShoppingCart,
    tint: AMBER,
    calls: "9k+ calls",
    greeting: "Hi! మీ cart లో items ఉన్నాయి. Order complete చేయడానికి ఏమైనా help కావాలా?",
    languages: ["Telugu", "English", "Hindi"],
  },
  {
    id: "insurance",
    name: "Insurance renewal reminder",
    summary: "Calls policyholders before the due date and helps them renew on time.",
    scenario: "A health policy lapses next week. The agent reminds the holder, answers premium questions, and sends the renewal link.",
    category: "reminder",
    icon: ShieldCheck,
    tint: AMBER,
    calls: "12k+ calls",
    greeting: "నమస్తే, మీ health insurance policy వచ్చే వారం renew చేయాలి.",
    languages: ["Telugu", "English"],
  },
  {
    id: "admissions",
    name: "Admissions enquiry",
    summary: "Answers course, fee and batch questions and books a counselling call.",
    scenario: "A parent asks about a coaching course. The agent shares fees and timings and books a counselling slot.",
    category: "lead",
    icon: GraduationCap,
    tint: BLUE,
    calls: "7k+ calls",
    greeting: "నమస్తే! మీరు ఏ course గురించి తెలుసుకోవాలనుకుంటున్నారు?",
    languages: ["Telugu", "English"],
  },
  {
    id: "service",
    name: "Vehicle service reminder",
    summary: "Reminds owners when service is due and books a slot at the workshop.",
    scenario: "A bike is due for its 6-month service. The agent reminds the owner and books a pick-up time.",
    category: "reminder",
    icon: CarFront,
    tint: GREEN,
    calls: "11k+ calls",
    greeting: "నమస్తే! మీ bike service due అయింది. ఈ వారం slot book చేయమంటారా?",
    languages: ["Telugu", "English"],
  },
  {
    id: "payment-recovery",
    name: "Missed payment recovery",
    summary: "Follows up on bounced or missed payments politely and records the next step.",
    scenario: "A payment bounced yesterday. The agent explains, asks when they can pay, and offers a new link.",
    category: "recovery",
    icon: HeartPulse,
    tint: BLUE,
    calls: "15k+ calls",
    greeting: "నమస్తే, నిన్న మీ payment complete కాలేదు. మళ్ళీ try చేయగలరా?",
    languages: ["Telugu", "Hindi", "English"],
  },
];
