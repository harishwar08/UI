"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ONBOARDING_PATH } from "@/lib/auth/roles";
import { NO_TURNSTILE_TOKEN, useTurnstile } from "@/components/ui/useTurnstile";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

import { AgreeToTerms } from "./AgreeToTerms";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { PasswordInput } from "./PasswordInput";
import { FIELD, SUBMIT } from "./styles";

const MIN_PASSWORD_LENGTH = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Why Supabase refused a sign-up, in words for the person signing up. */
function signupError(code: string | undefined, message: string): string {
  switch (code) {
    case "signup_disabled":
    case "email_provider_disabled":
      return "New accounts can't be made right now. Try again later.";
    case "weak_password":
      return "Choose a stronger password: longer, and not one used on other sites.";
    case "email_address_invalid":
      return "Enter a valid email address.";
    // Supabase's own email sender only writes to its project's team, until the project has its own.
    case "email_address_not_authorized":
      return "We can't send email to that address yet. Sign up with Google instead.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many sign-ups just now. Wait a few minutes and try again.";
    case "captcha_failed":
      return "We couldn't check that you're a person. Wait a moment and try again.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account for that email. Log in instead.";
    default:
      return message || "Couldn't create your account. Try again.";
  }
}

/**
 * Opens an account with email and password, or with Google. With email confirmation on, the
 * person confirms from their inbox and lands on onboarding; without it they go there at once.
 */
export function SignupForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const turnstile = useTurnstile("signup");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const address = email.trim();
    if (!EMAIL.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`);
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("Sign-up is not set up on this server.");
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setError("Could not connect to Supabase.");
      return;
    }

    setSubmitting(true);
    const captchaToken = await turnstile.getToken();
    if (captchaToken === null) {
      setSubmitting(false);
      setError(NO_TURNSTILE_TOKEN);
      return;
    }
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: address,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${ONBOARDING_PATH}`,
        data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        captchaToken,
      },
    });
    turnstile.reset();

    if (signUpError) {
      setSubmitting(false);
      setError(signupError(signUpError.code, signUpError.message));
      return;
    }
    // Signed in already when email confirmation is off. No router.refresh(): the push renders it fresh.
    if (data.session) {
      router.push(ONBOARDING_PATH);
      return;
    }
    setSubmitting(false);
    // With confirmation on, Supabase answers an email that has an account with a user and no
    // identities, and sends nothing.
    if (data.user && data.user.identities?.length === 0) {
      setError("There's already an account for that email. Log in instead, or reset your password.");
      return;
    }
    setSentTo(address);
  }

  if (sentTo) {
    return (
      <div className="space-y-4 text-sm">
        <p className="text-foreground">
          We sent a link to <span className="font-semibold">{sentTo}</span>. Open it to confirm your email, then you&apos;ll
          set up your business.
        </p>
        <p className="text-muted">No email after a few minutes? Check spam, or sign up again to get a new link.</p>
        <Link href="/login" className="inline-block font-semibold text-accent hover:underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 short:space-y-4">
      <GoogleButton disabled={submitting} onError={setError} />

      <OrDivider />

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <label className="block">
          <span className="sr-only">Your name</span>
          <input
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Your name"
            maxLength={120}
            className={FIELD}
          />
        </label>

        <label className="block">
          <span className="sr-only">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email, e.g. you@business.in"
            className={FIELD}
          />
        </label>

        <label className="block">
          <span className="sr-only">Password</span>
          <PasswordInput
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={`Password, at least ${MIN_PASSWORD_LENGTH} characters`}
            className={FIELD}
          />
        </label>

        {turnstile.widget}

        {error ? (
          <p role="alert" className="px-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={submitting} className={`${SUBMIT} mt-2`}>
          {submitting ? "Creating your account…" : "Create account"}
        </button>
      </form>

      <p className="text-center text-[15px] text-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Log in
        </Link>
      </p>

      <AgreeToTerms />
    </div>
  );
}
