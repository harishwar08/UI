"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { readGoogleAnswer } from "@/lib/auth/google-sign-in";
import { HOME_PATH, safeReturnPath } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/client";

/**
 * Finishes Google sign-in on /auth/google: Google's ID token becomes a Supabase session, and the person
 * goes on to the page's ?next= or the dashboard, which sends a new account on to onboarding. Anything
 * that goes wrong goes back to the login page with its ?error= code.
 */
export function GoogleReturn() {
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    // Once: reading the answer clears it, and React runs effects twice in development.
    if (started.current) return;
    started.current = true;

    async function finish() {
      const toLogin = (code: string) => router.replace(`/login?error=${code}`);
      const answer = readGoogleAnswer();
      if ("error" in answer) return toLogin(answer.error);
      const supabase = createClient();
      if (!supabase) return toLogin("not_configured");
      const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: answer.idToken, nonce: answer.nonce });
      if (error) return toLogin(error.code === "signup_disabled" ? "signup_closed" : "google_failed");
      router.replace(safeReturnPath(answer.next) ?? HOME_PATH);
    }
    void finish();
  }, [router]);

  return (
    <div role="status" className="flex justify-center">
      <span aria-hidden className="h-8 w-8 animate-spin rounded-full border-[3px] border-accent-soft border-t-accent" />
      <span className="sr-only">Signing you in…</span>
    </div>
  );
}
