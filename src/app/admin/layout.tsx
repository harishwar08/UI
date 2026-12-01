import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminNav } from "@/components/admin/AdminNav";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: { default: "Admin · Repeat Free", template: "%s · Admin · Repeat Free" }, robots: { index: false, follow: false } };

/** Every admin page: only admins get past this (everyone else sees a 404), with the section bar on top. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdmin();
  const supabase = createAdminClient();
  const { count } = supabase
    ? await supabase.from("setup_requests").select("id", { count: "exact", head: true }).eq("status", "new")
    : { count: 0 };

  return (
    // Dark only, whatever theme the site is set to; color-scheme makes selects and scrollbars dark too.
    <div className="min-h-svh bg-neutral-950 text-neutral-100 [color-scheme:dark]">
      <AdminNav email={session.email} newRequests={count ?? 0} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
