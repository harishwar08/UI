export type NavItem = {
  label: string;
  href: string;
  // Page exists but has nothing working behind it yet.
  soon?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

/** "closed" once someone closes the dashboard sidebar to its icons; read on the server so it loads that way. */
export const SIDEBAR_COOKIE = "rf_sidebar";

export const ownerNav: NavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Home", href: "/dashboard" }],
  },
  {
    label: "Build",
    items: [
      { label: "Agents Studio", href: "/dashboard/studio/agents" },
      { label: "Knowledge base", href: "/dashboard/ai-employee" },
      { label: "Business Information", href: "/dashboard/business" },
    ],
  },
  {
    label: "Deploy",
    items: [
      { label: "Campaigns", href: "/dashboard/campaigns" },
      { label: "Phone numbers", href: "/dashboard/numbers" },
      { label: "Integrations", href: "/dashboard/integrations" },
    ],
  },
  {
    label: "Results",
    items: [
      { label: "Leads", href: "/dashboard/leads" },
      { label: "Calls", href: "/dashboard/calls" },
      { label: "Appointments", href: "/dashboard/appointments" },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Usage & credits", href: "/dashboard/usage" },
      { label: "Settings", href: "/dashboard/settings" },
    ],
  },
];
