"use client";

import { Workflow } from "lucide-react";

import { EmptyState } from "../analytics/kit";
import { PageHeader } from "../shell/PageHeader";
import { ButtonLink } from "../ui/Button";

/** Workflow analytics: an enterprise feature, so the page offers the plans (as on the reference). */
export function WorkflowAnalyticsView() {
  return (
    <>
      <PageHeader title="Workflow Analytics" />
      <EmptyState
        icon={Workflow}
        className="pt-[4.5rem]"
        title="Workflows are only available for enterprise plans."
        text="Upgrade to an enterprise plan to see how your workflows perform across campaigns."
        actions={
          <>
            <ButtonLink href="/dashboard" variant="ghost" size="lg">Go to home</ButtonLink>
            <ButtonLink href="/dashboard/pricing" size="lg">Explore Plans</ButtonLink>
          </>
        }
      />
    </>
  );
}
