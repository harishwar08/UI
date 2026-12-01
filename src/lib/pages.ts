export type PageMeta = {
  title: string;
  description: string;
  breadcrumbs?: { label: string; href?: string }[];
  comingInPhase?: string;
  features?: string[];
  emptyTitle?: string;
  emptyDescription?: string;
};

export const ownerPages = {
  dashboard: {
    title: "Dashboard",
    description: "Your leads, what happened on their calls, and your setup — at a glance.",
  },
  aiEmployee: {
    title: "AI Employee",
    description: "Status, performance, and configuration summary for your voice employee.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "AI Employee" }],
    comingInPhase: "Phase 5+",
    features: [
      "Live / paused status and current version",
      "Calls handled and performance score",
      "Quick link to recent conversations",
    ],
  },
  calls: {
    title: "Calls",
    description: "How your AI employee's calls are going: pick-up rate, outcomes, and what customers ask about.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Calls" }],
    emptyTitle: "No calls yet",
    emptyDescription: "When your AI employee starts calling leads, the numbers and outcomes appear here.",
  },
  leads: {
    title: "Leads",
    description: "Everyone who filled your lead form, with the summary of their call.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Leads" }],
    emptyTitle: "No leads yet",
    emptyDescription: "When someone fills your lead form, they appear here along with what happened on their call.",
  },
  integrations: {
    title: "Integrations",
    description: "The services your AI employee works with: WhatsApp for the messages it sends, Google Calendar for the visits it books, and Facebook and Instagram for the leads it calls.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Integrations" }],
  },
  whatsapp: {
    title: "WhatsApp",
    description: "Everything on your WhatsApp number: the details your AI employee sent after calls, customers' replies, and whether each message was delivered and read.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Integrations", href: "/dashboard/integrations" },
      { label: "WhatsApp" },
    ],
    emptyTitle: "No WhatsApp messages yet",
    emptyDescription: "When a caller asks for details on WhatsApp, what your AI employee sends them and their replies appear here.",
  },
  appointments: {
    title: "Appointments",
    description: "Leads who asked to visit or book a time during their call.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Appointments" }],
    emptyTitle: "No appointments yet",
    emptyDescription: "When a lead asks to visit or book a time on a call, they appear here with their preferred time.",
  },
  campaigns: {
    title: "Campaigns",
    description: "Upload a list of numbers and your AI employee calls them for you, during calling hours, retrying anyone who doesn't pick up.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Campaigns" }],
    emptyTitle: "No campaigns yet",
    emptyDescription: "Create a campaign to call a list of past customers, enquiries or event sign-ups in one go.",
  },
  numbers: {
    title: "Phone numbers",
    description: "The numbers your agents call from. Leads see your own number, and each number takes as many calls at once as it has channels.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Phone numbers" }],
  },
  usage: {
    title: "Usage & credits",
    description: "Your credit balance, buying credits, what each day of calling cost, and every payment and charge.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Usage & credits" }],
  },
  businessHub: {
    title: "Business Information",
    description: "The basics of your business: its name, website, when it started, how many people work there and what it does.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Business Information" }],
  },
  products: {
    title: "Products & Services",
    description: "Product catalogue with variants used for price and stock lookups.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Products" },
    ],
    comingInPhase: "Phase 5",
    emptyTitle: "No products yet",
    emptyDescription: "Add products and variants so your AI employee can answer price and availability questions accurately.",
  },
  prices: {
    title: "Prices",
    description: "Current and scheduled prices with effective-date resolution.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Prices" },
    ],
    comingInPhase: "Phase 5",
    emptyTitle: "No prices configured",
    emptyDescription: "Set prices per variant. Schedule future changes — the AI picks up new values at the effective time.",
  },
  inventory: {
    title: "Inventory",
    description: "Current stock levels per variant and location.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Inventory" },
    ],
    comingInPhase: "Phase 5",
    emptyTitle: "No inventory records",
    emptyDescription: "Track stock so the AI can answer availability questions without guessing.",
  },
  offers: {
    title: "Offers",
    description: "Active and scheduled promotional offers.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Offers" },
    ],
    comingInPhase: "Phase 5",
    emptyTitle: "No offers yet",
    emptyDescription: "Create offers with effective dates. The AI uses only approved offer data at runtime.",
  },
  faqs: {
    title: "FAQs",
    description: "Structured answers for common customer questions.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "FAQs" },
    ],
    comingInPhase: "Phase 6",
    emptyTitle: "No FAQs yet",
    emptyDescription: "Add frequently asked questions. The AI retrieves these before generating an answer.",
  },
  documents: {
    title: "Documents",
    description: "Uploaded brochures, policies, and business documents for knowledge retrieval.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Documents" },
    ],
    comingInPhase: "Phase 6",
    emptyTitle: "No documents uploaded",
    emptyDescription: "Upload PDF, DOCX, or TXT files. They are parsed, chunked, and searched at conversation time.",
  },
  policies: {
    title: "Policies",
    description: "Return, warranty, delivery, and business policy rules.",
    breadcrumbs: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Business Information", href: "/dashboard/business" },
      { label: "Policies" },
    ],
    comingInPhase: "Phase 6",
    emptyTitle: "No policies added",
    emptyDescription: "Define policies the AI must follow when answering customer questions.",
  },
  settings: {
    title: "Settings",
    description: "Your profile, business, team, notifications, calling, billing and security.",
    breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Settings" }],
  },
} satisfies Record<string, PageMeta>;
