"use client";

import { useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import { createClient } from "@/lib/supabase/client";

import { Field, fieldClass, FormStatus, primaryButton, secondaryButton } from "./parts";

const MIN_PASSWORD_LENGTH = 8;

/** Sets a new password for the signed-in person. Same rules as the reset-password page. */
export function ChangePasswordForm() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaved("");
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== again) return setError("The two passwords do not match.");
    const supabase = createClient();
    if (!supabase) return setError("Sign-in isn't available right now.");
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(
        updateError.code === "same_password"
          ? "Choose a password different from your current one."
          : updateError.code === "reauthentication_needed"
            ? "For safety, sign out and back in, then change your password."
            : "Could not change your password. Try again."
      );
      return;
    }
    setPassword("");
    setAgain("");
    setSaved("Password changed. Use the new one next time you sign in.");
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
        </Field>
        <Field label="New password again">
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={fieldClass} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !password} className={primaryButton}>
          {busy ? "Changing…" : "Change password"}
        </button>
        <FormStatus error={error} saved={saved} />
      </div>
    </form>
  );
}

/** Ends every session of this login except the one on this device. */
export function SignOutOthersButton() {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function signOutOthers() {
    const confirmed = await confirm({
      title: "Sign out of every other device?",
      message: "Phones and computers where you're signed in will need your password again. This device stays signed in.",
      confirmLabel: "Sign out others",
    });
    if (!confirmed) return;
    const supabase = createClient();
    if (!supabase) return setError("Sign-in isn't available right now.");
    setBusy(true);
    setError("");
    const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
    setBusy(false);
    if (signOutError) setError("Could not sign out the other devices. Try again.");
    else setSaved("Done. Every other device is signed out.");
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={signOutOthers} disabled={busy} className={secondaryButton}>
        {busy ? "Signing out…" : "Sign out of other devices"}
      </button>
      <FormStatus error={error} saved={saved} />
    </div>
  );
}
