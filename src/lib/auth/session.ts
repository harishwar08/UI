import { cache } from "react";

import { redirect } from "next/navigation";

import { isPlatformAdmin } from "@/lib/auth/admin-emails";
import { ONBOARDING_PATH } from "@/lib/auth/roles";
import type { Profile } from "@/lib/database.types";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createClient } from "@/lib/supabase/server";

export type SessionContext = {
  userId: string;
  email: string;
  profile: Profile;
};

/**
 * Cached per request: the layout and the page it renders both need the
 * session, and each uncached call costs an auth round trip plus a profile
 * query.
 */
export const getSessionContext = cache(async function getSessionContext(): Promise<SessionContext | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) return null;

  const typedProfile = profile as Profile;

  return {
    userId: user.id,
    email: user.email ?? typedProfile.email,
    profile: typedProfile,
  };
});

export async function requireAuth(): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  return session;
}

/**
 * A signed-in account with a business. One that hasn't set its business up yet does that first,
 * except an admin without a business, whose home is the admin portal.
 */
export async function requireDashboardAccess(): Promise<SessionContext> {
  const session = await requireAuth();
  if (!(await getOwnerWorkspace(session.userId)).primaryBusiness) redirect(isPlatformAdmin(session.email) ? "/admin" : ONBOARDING_PATH);
  return session;
}
