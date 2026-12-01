"use client";

import { useState } from "react";

import { EMPLOYEE_COUNTS } from "@/lib/settings/business";

import { Field, fieldClass, FormStatus, OwnerOnlyNote, primaryButton, Soon } from "./parts";

type Form = { name: string; website: string; foundedYear: string; employeeCount: string; description: string };

type Props = {
  businessId: string;
  initial: Form;
  // False until the phase 54 migration adds the columns; those fields show as Soon until then.
  hasProfileFields: boolean;
  canManage: boolean;
};

/** Business Information: the basic details of the business. What agents say lives in Agents Studio. */
export function BusinessProfileForm({ businessId, initial, hasProfileFields, canManage }: Props) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm({ ...form, [key]: e.target.value });
    setSaved("");
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { name, ...profile } = form;
      const res = await fetch("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, name, ...(hasProfileFields ? profile : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save the business details.");
      const b = data.business ?? {};
      setForm({
        name: b.name ?? form.name,
        website: b.website ?? "",
        foundedYear: b.founded_year ? String(b.founded_year) : "",
        employeeCount: b.employee_count ?? "",
        description: b.description ?? "",
      });
      setSaved("Saved.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const locked = !canManage || busy;
  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name">
          <input value={form.name} onChange={set("name")} required maxLength={200} disabled={locked} className={fieldClass} />
        </Field>
        {hasProfileFields ? (
          <>
            <Field label="Website">
              <input
                value={form.website}
                onChange={set("website")}
                inputMode="url"
                autoComplete="url"
                placeholder="yourbusiness.in"
                maxLength={200}
                disabled={locked}
                className={fieldClass}
              />
            </Field>
            <Field label="Year established">
              <input
                value={form.foundedYear}
                onChange={set("foundedYear")}
                inputMode="numeric"
                placeholder="2015"
                maxLength={4}
                disabled={locked}
                className={fieldClass}
              />
            </Field>
            <Field label="Number of employees">
              <select value={form.employeeCount} onChange={set("employeeCount")} disabled={locked} className={fieldClass}>
                <option value="">Choose</option>
                {EMPLOYEE_COUNTS.map((count) => (
                  <option key={count.value} value={count.value}>
                    {count.label}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
      </div>
      {hasProfileFields ? (
        <Field label="What the business does" hint="A few lines: what you sell or offer, and to whom. Up to 1,000 characters.">
          <textarea value={form.description} onChange={set("description")} rows={4} maxLength={1000} disabled={locked} className={fieldClass} />
        </Field>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted">
          Website, year established, number of employees and what the business does
          <Soon />
        </div>
      )}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "Saving…" : "Save business details"}
          </button>
          <FormStatus error={error} saved={saved} />
        </div>
      ) : (
        <OwnerOnlyNote />
      )}
    </form>
  );
}
