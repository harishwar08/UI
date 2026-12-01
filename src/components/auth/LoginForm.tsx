"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { NO_TURNSTILE_TOKEN, useTurnstile } from "@/components/ui/useTurnstile";
import { MUST_CHANGE_PASSWORD } from "@/lib/auth/password";
import { HOME_PATH, safeReturnPath } from "@/lib/auth/roles";
import { ASK_FOR_ACCOUNT_HREF, SIGNUPS_OPEN } from "@/lib/auth/signups";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

import { AgreeToTerms } from "./AgreeToTerms";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { PasswordInput } from "./PasswordInput";
import { FIELD, SUBMIT } from "./styles";

function nextParam(): string | null {
  return new URLSearchParams(window.location.search).get("next");
}

export function LoginForm({ initialError = null }: { initialError?: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const turnstile = useTurnstile("login");
  const supabaseReady = isSupabaseConfigured();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password.trim()) {
      setError("Enter an email and password to continue.");
      return;
    }

    if (!supabaseReady) {
      setError("Supabase is not configured. Copy .env.example to .env.local and add your project keys.");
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

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: { captchaToken },
    });
    turnstile.reset();

    if (signInError || !data.user) {
      setSubmitting(false);
      setError(
        signInError?.code === "email_not_confirmed"
          ? "Confirm your email first: open the link we sent you, then log in."
          : signInError?.code === "captcha_failed"
            ? "We couldn't check that you're a person. Wait a moment and try again."
            : signInError?.message ?? "Sign in failed. Check your credentials."
      );
      return;
    }

    // A login still on the password we sent goes straight to choosing its own. Sent by way of the
    // dashboard, the browser would keep the dashboard as that redirect, and the form's push to the
    // dashboard afterwards would land back on the form.
    if (data.user.user_metadata?.[MUST_CHANGE_PASSWORD] === true) {
      router.push("/reset-password?first=1");
      return;
    }

    // No router.refresh() after this: pages aren't cached in the browser, so the push already
    // renders the next page with the new session, and a refresh would render it a second time.
    // An account that hasn't set up its business yet is sent on to onboarding from the dashboard.
    router.push(safeReturnPath(nextParam()) ?? HOME_PATH);
  }

  return (
    <div className="space-y-6 short:space-y-4">
      {/* Google makes an account the first time, so it goes while sign-ups are closed. */}
      {SIGNUPS_OPEN ? (
        <>
          <GoogleButton disabled={submitting} onError={setError} />
          <OrDivider />
        </>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="sr-only">Email</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email, e.g. you@business.in"
            className={FIELD}
          />
        </label>

        <label className="block">
          <span className="sr-only">Password</span>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            className={FIELD}
          />
        </label>

        {turnstile.widget}

        <div className="flex justify-end px-3">
          <Link href="/forgot-password" className="text-sm font-medium text-accent hover:underline">
            Forgot password?
          </Link>
        </div>

        {error ? (
          <p role="alert" className="px-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={submitting} className={`${SUBMIT} mt-2`}>
          {submitting ? "Signing in…" : "Log in"}
        </button>
      </form>

      <p className="text-center text-[15px] text-foreground">
        Don&apos;t have an account?{" "}
        <Link href={SIGNUPS_OPEN ? "/signup" : ASK_FOR_ACCOUNT_HREF} className="font-semibold text-accent hover:underline">
          {SIGNUPS_OPEN ? "Create one" : "Ask us for one"}
        </Link>
      </p>

      <AgreeToTerms />
    </div>
  );
}
