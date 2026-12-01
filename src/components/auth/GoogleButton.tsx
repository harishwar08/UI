"use client";

import { useEffect, useState } from "react";

import { GOOGLE_CLIENT_ID, openGoogle } from "@/lib/auth/google-sign-in";
import { createClient } from "@/lib/supabase/client";

import { PROVIDER } from "./styles";

type Props = { disabled?: boolean; onError: (message: string | null) => void };

/**
 * Sign in or sign up with Google: both make the account the first time, and a new account goes on
 * from the dashboard to onboarding like any other. With NEXT_PUBLIC_GOOGLE_CLIENT_ID set, straight to
 * Google and back to /auth/google (src/lib/auth/google-sign-in.ts), so Google's chooser names this site;
 * without it, through Supabase and /auth/callback, where it names the project's supabase.co address.
 */
export function GoogleButton({ disabled, onError }: Props) {
  const [redirecting, setRedirecting] = useState(false);

  // Back from Google, the browser may restore this page as it was left, still "Opening Google…".
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setRedirecting(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function handleGoogle() {
    onError(null);
    setRedirecting(true);
    const next = new URLSearchParams(window.location.search).get("next");
    const error = GOOGLE_CLIENT_ID ? await openGoogle(GOOGLE_CLIENT_ID, next) : await openViaSupabase(next);
    if (error) {
      setRedirecting(false);
      onError(error);
    }
  }

  return (
    <button
      type="button"
      onClick={handleGoogle}
      disabled={redirecting || disabled}
      className={PROVIDER}
    >
      <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {redirecting ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}

/** Supabase's Google sign-in, used until NEXT_PUBLIC_GOOGLE_CLIENT_ID is set. Returns a message if it can't start. */
async function openViaSupabase(next: string | null): Promise<string | null> {
  const supabase = createClient();
  if (!supabase) return "Could not connect to Supabase.";
  // /auth/callback then sends the person on to the page's ?next=, or the dashboard.
  const callback = new URL("/auth/callback", window.location.origin);
  if (next) callback.searchParams.set("next", next);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString() },
  });
  return error?.message ?? null;
}

/** The "or" rule between the Google button and the email form. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-4 text-sm font-medium text-muted">
      <span className="h-px flex-1 bg-border" />
      OR
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
