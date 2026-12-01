import { cookies } from "next/headers";

import type { WelcomeCreditsProps } from "@/components/billing/WelcomeCredits";
import type { AccountSummary } from "@/components/shell/AccountMenu";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { SIDEBAR_COOKIE, type NavGroup } from "@/lib/navigation";

type AppShellProps = {
  children: React.ReactNode;
  nav: NavGroup[];
  title: string;
  subtitle: string;
  homeHref: string;
  businessId: string;
  account: AccountSummary;
  /** A new business's free-credits welcome, shown in the top bar; null once it's spent or hidden. */
  welcome: WelcomeCreditsProps | null;
};

/** Console-style frame: a floating sidebar card beside the page, with the top bar above the page. */
export async function AppShell({ children, nav, title, subtitle, homeHref, businessId, account, welcome }: AppShellProps) {
  // A sidebar closed to its icons loads closed, with no flash of it open first.
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "closed";

  return (
    <div data-app-shell className="min-h-full bg-background md:flex md:gap-3 md:p-3">
      <Sidebar groups={nav} title={title} subtitle={subtitle} homeHref={homeHref} initialCollapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar businessId={businessId} account={account} welcome={welcome} />
        <main className="min-w-0 flex-1 px-4 py-5 md:px-5 md:pb-4 md:pt-2">{children}</main>
      </div>
    </div>
  );
}
