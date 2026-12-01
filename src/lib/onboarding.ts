/**
 * A new account's first step: the business it runs. Sign-up makes the login; this makes the
 * business, a self-serve one, and the account its owner, with its free credits. Everything after
 * (agents, knowledge, campaigns) belongs to that business. One business per account.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { grantSignupCredits } from "@/lib/billing/credits";
import type { Database, Profile } from "@/lib/database.types";
import { formatE164PhoneNumber } from "@/lib/phone";

type AdminClient = SupabaseClient<Database>;

export type UserType = NonNullable<Profile["user_type"]>;

/** Onboarding's first question, so we know who uses the platform. Kept on the profile. */
export const USER_TYPES: readonly { value: UserType; label: string; description: string }[] = [
  { value: "business_owner", label: "Business owner", description: "I want an agent to call my leads" },
  { value: "side_hustle", label: "Side hustle", description: "I run something alongside my job or studies" },
  { value: "developer", label: "Developer", description: "I build for clients or test voice agents" },
  { value: "other", label: "Other", description: "Something else" },
];

/** Kinds of business offered as suggestions. The agent hears the one chosen as the business's type. */
export const BUSINESS_TYPES = [
  "Real estate",
  "Retail",
  "Healthcare",
  "Education",
  "Automobile",
  "Finance and insurance",
  "Travel and hospitality",
  "Home services",
  "Restaurant",
] as const;

export type OnboardingInput = {
  businessName: string;
  businessType: string | null;
  phone: string | null;
  fullName: string | null;
  userType: UserType | null;
  // What they typed under "Other"; null for every other choice.
  userTypeOther: string | null;
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** The onboarding form's fields, checked. */
export function readOnboarding(body: unknown): { input: OnboardingInput } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const businessName = text(b.businessName, 200);
  if (!businessName) return { error: "Enter your business's name." };
  const rawPhone = text(b.phone, 30);
  const phone = rawPhone ? formatE164PhoneNumber(rawPhone) : "";
  if (phone && !/^\+\d{8,15}$/.test(phone)) return { error: "Enter a valid phone number, or leave it empty." };
  // Optional here: a page loaded before the question existed doesn't send it.
  const userType = USER_TYPES.find((type) => type.value === b.userType)?.value ?? null;
  return {
    input: {
      businessName,
      businessType: text(b.businessType, 80) || null,
      phone: phone || null,
      fullName: text(b.fullName, 120) || null,
      userType,
      userTypeOther: userType === "other" ? text(b.userTypeOther, 80) || null : null,
    },
  };
}

export type OnboardingResult = { ok: true; businessId: string; created: boolean } | { ok: false; error: string };

/** The first business the account joined, or null. Errors count as unknown, never as none. */
async function firstBusinessOf(supabase: AdminClient, userId: string): Promise<{ id: string | null } | { error: string }> {
  const { data, error } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    // Two rows made in the same instant still come back in one order for every request.
    .order("id", { ascending: true })
    .limit(1);
  if (error) return { error: error.message };
  return { id: data?.[0]?.business_id ?? null };
}

/** The name and who they are. If phase 46 hasn't run, the update fails and the name is saved on its own. */
async function saveProfile(supabase: AdminClient, userId: string, input: OnboardingInput) {
  const fields = {
    ...(input.fullName ? { full_name: input.fullName } : {}),
    ...(input.userType ? { user_type: input.userType } : {}),
    ...(input.userTypeOther ? { user_type_other: input.userTypeOther } : {}),
  };
  if (!Object.keys(fields).length) return;
  const { error } = await supabase.from("profiles").update(fields).eq("id", userId);
  if (!error || !input.userType) return;
  console.error(`[Onboarding] saving user_type for ${userId} failed: ${error.message}`);
  if (input.fullName) await supabase.from("profiles").update({ full_name: input.fullName }).eq("id", userId);
}

/**
 * Makes the account's business and its owner membership, on the service role (signed-in users
 * can't write either table). Safe to send twice: an account that has a business keeps it, and
 * if two requests race, the one that lost removes the business it made.
 */
export async function createOwnBusiness(
  supabase: AdminClient,
  user: { userId: string; email: string },
  input: OnboardingInput
): Promise<OnboardingResult> {
  const existing = await firstBusinessOf(supabase, user.userId);
  if ("error" in existing) return { ok: false, error: "Couldn't check your account. Try again." };
  if (existing.id) return { ok: true, businessId: existing.id, created: false };

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .insert({
      name: input.businessName,
      industry: input.businessType,
      phone: input.phone,
      email: user.email.toLowerCase() || null,
      timezone: "Asia/Kolkata",
      status: "active",
      account_type: "self_serve",
      // New accounts test from the platform's number ("Call my phone") but need a number of their
      // own for campaigns, callbacks and Go live, until an admin allows them more (/admin). Set
      // here rather than by the column's default (true since phase 61), so no migration is needed.
      uses_platform_number: false,
    })
    .select("id")
    .single();
  if (businessError || !business) return { ok: false, error: "Couldn't create your business. Try again." };

  const { error: memberError } = await supabase.from("business_members").insert({ business_id: business.id, user_id: user.userId, role: "owner" });
  if (memberError) {
    await supabase.from("businesses").delete().eq("id", business.id);
    return { ok: false, error: "Couldn't create your business. Try again." };
  }

  // Two submits at once each made a business: the first one joined stays, the other goes.
  const first = await firstBusinessOf(supabase, user.userId);
  if (!("error" in first) && first.id && first.id !== business.id) {
    await supabase.from("businesses").delete().eq("id", business.id);
    return { ok: true, businessId: first.id, created: false };
  }

  await saveProfile(supabase, user.userId, input);
  await grantSignupCredits(supabase, business.id);
  return { ok: true, businessId: business.id, created: true };
}
