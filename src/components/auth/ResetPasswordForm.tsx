"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { MUST_CHANGE_PASSWORD } from "@/lib/auth/password";
import { createClient } from "@/lib/supabase/client";

import { PasswordInput } from "./PasswordInput";
import { FIELD, SUBMIT } from "./styles";

const MIN_PASSWORD_LENGTH = 8;

/**
 * Sets a new password for whoever the reset link signed in, or, with firstLogin, for an owner
 * replacing a password someone else chose for them. Without a session (an old link, or one opened in
 * another browser) there is nobody to update, so it says so.
 */
export function ResetPasswordForm({ firstLogin = false }: { firstLogin?: boolean }) {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setError("Could not connect to Supabase.");
      return;
    }

    setSaving(true);
    // Clearing the flag in the same update lets the owner into the dashboard from now on.
    const { error: updateError } = await supabase.auth.updateUser({ password, data: { [MUST_CHANGE_PASSWORD]: null } });
    if (updateError) {
      setSaving(false);
      setError(
        /different from the old/i.test(updateError.message)
          ? firstLogin
            ? "Choose a password different from the one we sent you."
            : "Choose a password different from your old one."
          : firstLogin
            ? "Could not save the new password. Try again."
            : "Could not save the new password. Request a new reset link and try again."
      );
      return;
    }
    // Signed in already. The push renders the dashboard fresh, so no router.refresh() (that would
    // render it twice).
    router.push("/dashboard");
  }

  if (signedIn === null) return <p className="text-sm text-muted">{firstLogin ? "Loading…" : "Checking your reset link…"}</p>;

  if (!signedIn) {
    return (
      <div className="space-y-4 text-sm">
        <p className="text-foreground">
          This reset link has expired or was opened in a different browser from the one that asked for it.
        </p>
        <Link href="/forgot-password" className="inline-block font-semibold text-accent hover:underline">
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <label className="block space-y-2">
        <span className="block px-5 text-sm font-medium text-foreground">New password</span>
        <PasswordInput
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={FIELD}
        />
      </label>
      <label className="block space-y-2">
        <span className="block px-5 text-sm font-medium text-foreground">Type it again</span>
        <PasswordInput
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className={FIELD}
        />
      </label>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <button
        type="submit"
        disabled={saving}
        className={SUBMIT}
      >
        {saving ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
