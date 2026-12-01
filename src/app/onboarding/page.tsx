import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { OnboardingForm } from "@/components/onboarding/OnboardingForm";
import { HOME_PATH } from "@/lib/auth/roles";
import { requireAuth } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";

/** A new account's one step before the dashboard: the business it runs. */
export default async function OnboardingPage() {
  const session = await requireAuth();
  if ((await getOwnerWorkspace(session.userId)).primaryBusiness) redirect(HOME_PATH);

  // The new-account trigger falls back to the email's first part; that isn't a name to offer.
  const name = session.profile.full_name ?? "";
  const initialName = name && name !== session.email.split("@")[0] ? name : "";

  return (
    <AuthShell
      title="Set up your business"
      description="Two quick steps, then you'll build the agent that calls your leads."
      headerAction={<SignOutButton />}
    >
      <OnboardingForm initialName={initialName} />
    </AuthShell>
  );
}
