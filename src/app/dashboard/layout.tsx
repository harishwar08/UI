import { requireDashboardAccess } from "@/lib/auth/session";
import { getBalancePaise } from "@/lib/billing/credits";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { Shell } from "@/v2/shell/Shell";

/** Every dashboard page sits in the ui-v2 shell: product rail, nav panel, page, assistant. */
export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  // requireDashboardAccess has already sent anyone without a business to onboarding.
  const business = workspace.primaryBusiness!;
  const admin = createAdminClient();
  const balancePaise = admin ? await getBalancePaise(admin, business.id).catch(() => null) : null;

  return (
    <Shell
      businessName={business.name}
      email={session.email}
      userName={session.profile.full_name?.trim() || null}
      credits={balancePaise === null ? null : Math.floor(balancePaise / 100)}
    >
      {children}
    </Shell>
  );
}
