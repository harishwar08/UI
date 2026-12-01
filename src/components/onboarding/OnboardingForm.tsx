"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FIELD, SUBMIT } from "@/components/auth/styles";
import { USER_TYPES, type UserType } from "@/lib/onboarding";

import { BusinessTypeField } from "./BusinessTypeField";

/** Line icons for the first question's choices, by USER_TYPES value. */
const USER_TYPE_ICONS: Record<UserType, string[]> = {
  business_owner: ["M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"],
  side_hustle: ["M22 7 13.5 15.5 8.5 10.5 2 17", "M16 7h6v6"],
  developer: ["m16 18 6-6-6-6", "m8 6-6 6 6 6"],
  other: ["M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"],
};

/** What the business step's chip says about the first answer. */
function whoTheyAre(userType: UserType, other: string) {
  if (userType === "business_owner") return "You're a business owner";
  if (userType === "side_hustle") return "You're here for a side hustle";
  if (userType === "developer") return "You're a developer";
  return `You told us: ${other}`;
}

/**
 * A new account's two steps: who they are (business owner, side hustle, developer, or other, which
 * they type out), then the business: its name, what kind it is, and a phone number. Then on to
 * building an agent.
 */
export function OnboardingForm({ initialName }: { initialName: string }) {
  const router = useRouter();
  const [userType, setUserType] = useState<UserType | null>(null);
  const [userTypeOther, setUserTypeOther] = useState("");
  const [otherError, setOtherError] = useState<string | null>(null);
  const [step, setStep] = useState<"who" | "business">("who");
  const [form, setForm] = useState({ fullName: initialName, businessName: "", businessType: "", phone: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });
  const owner = userType === "business_owner";

  function continueAsOther(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userTypeOther.trim()) {
      setOtherError("Tell us what describes you.");
      return;
    }
    setOtherError(null);
    setStep("business");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!form.businessName.trim()) {
      setError(owner ? "Enter your business's name." : "Enter a name for your business or project.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, userType, userTypeOther: userType === "other" ? userTypeOther : "" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Couldn't create your business. Try again.");
        setSubmitting(false);
        return;
      }
      // Next: the first agent. The push renders the page fresh, so no router.refresh().
      router.push("/dashboard/studio/agents/new");
    } catch {
      setError("Could not reach the server. Try again.");
      setSubmitting(false);
    }
  }

  if (step === "who" || !userType) {
    return (
      <fieldset className="space-y-4">
        <legend className="mb-4 px-5 text-sm font-medium text-foreground">First, which of these describes you?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {USER_TYPES.map((type) => {
            const chosen = type.value === userType;
            return (
              <button
                key={type.value}
                type="button"
                aria-pressed={chosen}
                onClick={() => {
                  setUserType(type.value);
                  // "Other" stays here so they type what describes them before moving on.
                  if (type.value !== "other") setStep("business");
                }}
                className={`flex cursor-pointer items-start gap-3 rounded-3xl border bg-surface p-4 text-left transition hover:border-accent/50 hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/20 ${
                  chosen ? "border-accent ring-3 ring-accent/15" : "border-border"
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    {USER_TYPE_ICONS[type.value].map((d) => (
                      <path key={d} d={d} />
                    ))}
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-ink">{type.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{type.description}</span>
                </span>
              </button>
            );
          })}
        </div>

        {userType === "other" ? (
          <form onSubmit={continueAsOther} className="space-y-3 pt-2" noValidate>
            <label className="block space-y-2">
              <span className="block px-5 text-sm font-medium text-foreground">What describes you?</span>
              <input
                type="text"
                autoFocus
                maxLength={80}
                value={userTypeOther}
                onChange={(event) => {
                  setUserTypeOther(event.target.value);
                  setOtherError(null);
                }}
                placeholder="Like freelancer, agency or teacher"
                aria-invalid={otherError ? true : undefined}
                aria-describedby={otherError ? "user-type-other-error" : undefined}
                className={FIELD}
              />
            </label>
            {otherError ? (
              <p id="user-type-other-error" role="alert" className="px-5 text-sm text-red-700">
                {otherError}
              </p>
            ) : null}
            <button type="submit" className={SUBMIT}>
              Continue
            </button>
          </form>
        ) : null}
      </fieldset>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="flex items-center justify-between gap-3 rounded-full bg-accent-soft/60 px-5 py-2.5 text-sm">
        <span className="min-w-0 truncate text-muted">{whoTheyAre(userType, userTypeOther.trim())}</span>
        <button
          type="button"
          onClick={() => setStep("who")}
          className="cursor-pointer font-semibold text-accent underline-offset-2 hover:underline"
        >
          Change
        </button>
      </div>

      <label className="block space-y-2">
        <span className="block px-5 text-sm font-medium text-foreground">Your name</span>
        <input type="text" autoComplete="name" maxLength={120} value={form.fullName} onChange={set("fullName")} className={FIELD} />
      </label>

      <label className="block space-y-2">
        <span className="block px-5 text-sm font-medium text-foreground">{owner ? "Business name" : "Business or project name"}</span>
        <input
          type="text"
          autoComplete="organization"
          required
          autoFocus
          maxLength={200}
          value={form.businessName}
          onChange={set("businessName")}
          placeholder="Sunrise Homes"
          className={FIELD}
        />
      </label>

      <div className="space-y-2">
        <label id="business-type-label" htmlFor="business-type" className="block px-5 text-sm font-medium text-foreground">
          What kind of business is it?
        </label>
        <BusinessTypeField
          id="business-type"
          labelledBy="business-type-label"
          describedBy="business-type-hint"
          size="lg"
          value={form.businessType}
          onChange={(businessType) => setForm({ ...form, businessType })}
          selectClassName={FIELD}
          inputClassName={FIELD}
        />
        <p id="business-type-hint" className="px-5 text-xs text-muted">
          Your agent tells callers this. Not in the list? Pick Other and type it.
        </p>
      </div>

      <label className="block space-y-2">
        <span className="block px-5 text-sm font-medium text-foreground">Business phone (optional)</span>
        <input type="tel" autoComplete="tel" maxLength={30} value={form.phone} onChange={set("phone")} placeholder="98765 43210" className={FIELD} />
      </label>

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className={SUBMIT}
      >
        {submitting ? "Setting up…" : "Continue"}
      </button>
    </form>
  );
}
