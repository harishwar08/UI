import { requireDashboardAccess } from "@/lib/auth/session";
import { getBalancePaise } from "@/lib/billing/credits";
import { razorpayKeys } from "@/lib/billing/razorpay";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { PricingView } from "@/v2/pricing/PricingView";

/** Plans & pricing: the plan cards and adding credits. */
export default async function PricingPage() {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const admin = createAdminClient();
  const balancePaise = admin && workspace.primaryBusiness ? await getBalancePaise(admin, workspace.primaryBusiness.id) : 0;

  return (
    <PricingView
      paymentsReady={razorpayKeys() !== null}
      balanceCredits={Math.floor(balancePaise / 100)}
    />
  );
}
