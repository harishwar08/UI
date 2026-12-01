import { BusinessProfileForm } from "@/components/settings/BusinessProfileForm";
import { Card, NotSetUp } from "@/components/settings/parts";
import { AppSectionPage } from "@/components/shell/AppSectionPage";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { ownerPages } from "@/lib/pages";
import { hasProfileFields } from "@/lib/settings/business";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function BusinessInformationPage() {
  const session = await requireDashboardAccess();
  // The owner's business.
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();
  const canManage = business && admin ? await canManageBusiness(admin, session, business.id) : false;

  return (
    <AppSectionPage meta={ownerPages.businessHub} showEmpty={false}>
      {business ? (
        <Card title="Basic details">
          <BusinessProfileForm
            businessId={business.id}
            initial={{
              name: business.name,
              website: business.website ?? "",
              foundedYear: business.founded_year ? String(business.founded_year) : "",
              employeeCount: business.employee_count ?? "",
              description: business.description ?? "",
            }}
            hasProfileFields={hasProfileFields(business)}
            canManage={canManage}
          />
        </Card>
      ) : (
        <NotSetUp />
      )}
    </AppSectionPage>
  );
}
