"use client";

import { useState } from "react";

import { BusinessTypeField } from "@/components/onboarding/BusinessTypeField";

import { Field, fieldClass, FormStatus, OwnerOnlyNote, primaryButton, Soon } from "./parts";

type Props = {
  businessId: string;
  initial: { name: string; businessType: string; phone: string; email: string; address: string; gstNumber: string };
  // False until the phase 26 migration adds the columns; the two fields show as Soon until then.
  hasAddressFields: boolean;
  canManage: boolean;
};

/** The business's own details. Its website, age, size and what it does are on Business Information. */
export function BusinessForm({ businessId, initial, hasAddressFields, canManage }: Props) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [key]: e.target.value });
    setSaved("");
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { address, gstNumber, ...basics } = form;
      const res = await fetch("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, ...basics, ...(hasAddressFields ? { address, gstNumber } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save the business details.");
      const b = data.business ?? {};
      setForm({
        name: b.name ?? form.name,
        businessType: b.industry ?? "",
        phone: b.phone ?? "",
        email: b.email ?? "",
        address: b.address ?? "",
        gstNumber: b.gst_number ?? "",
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
        {/* Not a Field: its <label> would wrap two controls, the list and the Other box. */}
        <div>
          <span id="settings-business-type" className="text-xs font-semibold text-muted">
            Type of business
          </span>
          <div className="mt-1">
            <BusinessTypeField
              labelledBy="settings-business-type"
              describedBy="settings-business-type-hint"
              value={form.businessType}
              onChange={(businessType) => {
                setForm({ ...form, businessType });
                setSaved("");
              }}
              disabled={locked}
              selectClassName={fieldClass}
              inputClassName={fieldClass}
            />
          </div>
          <span id="settings-business-type-hint" className="mt-1 block text-[11px] text-muted">
            Your agents tell callers this. A live agent says the new one after you go live again.
          </span>
        </div>
        <Field label="Business phone">
          <input value={form.phone} onChange={set("phone")} type="tel" placeholder="+91 40 1234 5678" disabled={locked} className={fieldClass} />
        </Field>
        <Field label="Business email">
          <input value={form.email} onChange={set("email")} type="email" placeholder="hello@yourbusiness.in" disabled={locked} className={fieldClass} />
        </Field>
        {hasAddressFields ? (
          <Field label="GST number" hint="15 characters, like 36ABCDE1234F1Z5. Leave empty if you aren't registered.">
            <input
              value={form.gstNumber}
              onChange={set("gstNumber")}
              maxLength={15}
              autoCapitalize="characters"
              disabled={locked}
              className={`${fieldClass} uppercase`}
            />
          </Field>
        ) : null}
      </div>
      {hasAddressFields ? (
        <Field label="Address">
          <textarea value={form.address} onChange={set("address")} rows={2} maxLength={300} disabled={locked} className={fieldClass} />
        </Field>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted">
          Address and GST number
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
