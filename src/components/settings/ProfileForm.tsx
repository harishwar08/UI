"use client";

import { useState } from "react";

import { LANGUAGES, TIME_ZONES, type ProfilePreferences } from "@/lib/settings/profile";

import { Field, fieldClass, FormStatus, primaryButton } from "./parts";

type Props = { email: string; fullName: string; preferences: ProfilePreferences };

/** The signed-in person's own details. Email is their login, so it isn't changed here. */
export function ProfileForm({ email, fullName, preferences }: Props) {
  const [form, setForm] = useState({ fullName, ...preferences });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [key]: e.target.value });
    setSaved("");
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save your details.");
      setForm({ ...form, ...data.profile });
      setSaved("Saved.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <input value={form.fullName} onChange={set("fullName")} autoComplete="name" required maxLength={100} className={fieldClass} />
        </Field>
        <Field label="Email" hint="This is how you sign in.">
          <input value={email} readOnly disabled className={fieldClass} />
        </Field>
        <Field label="Phone">
          <input
            value={form.phone}
            onChange={set("phone")}
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            className={fieldClass}
          />
        </Field>
        <Field label="Preferred language">
          <select value={form.language} onChange={set("language")} className={fieldClass}>
            {LANGUAGES.map((language) => (
              <option key={language}>{language}</option>
            ))}
          </select>
        </Field>
        <Field label="Time zone">
          <select value={form.timeZone} onChange={set("timeZone")} className={fieldClass}>
            {TIME_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replace("_", " ")}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        <FormStatus error={error} saved={saved} />
      </div>
    </form>
  );
}
