"use client";

import { FileSpreadsheet, Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { contactsFromCsv, reviewContacts, type ContactInput, type ContactRow } from "@/lib/campaigns/contacts";

export type Recipients = { file: string; rows: ContactRow[] };

const SAMPLE = "name,phone,notes\nRavi Kumar,9876543210,Asked about iPhone 16\nAnjali,+91 98123 45678,";
const SAMPLE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`;

export function readyContacts(recipients: Recipients | null): ContactInput[] {
  return (recipients?.rows ?? []).filter((r) => r.status === "ready").map((r) => r.contact);
}

/** Step 2: the contact list, from a CSV dropped or browsed for, checked row by row before calling. */
export function RecipientsStep({ value, onChange, error }: { value: Recipients | null; onChange: (next: Recipients | null) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState("");

  async function read(file: File | undefined) {
    if (!file) return;
    setProblem("");
    const contacts = contactsFromCsv(await file.text());
    if (!contacts.length) return setProblem("No contacts found. The file needs a phone column.");
    onChange({ file: file.name, rows: reviewContacts(contacts) });
  }

  const count = (status: ContactRow["status"]) => value?.rows.filter((r) => r.status === status).length ?? 0;

  return (
    <div className="space-y-4">
      {value ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-rf-line px-4 py-3">
            <span className="grid size-9 place-items-center rounded-xl bg-rf-tile text-rf-ink-2">
              <FileSpreadsheet className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.7813rem] font-medium">{value.file}</p>
              <p className="text-[0.7188rem] text-rf-muted">
                {count("ready")} ready to call{count("invalid") ? ` · ${count("invalid")} invalid` : ""}
                {count("duplicate") ? ` · ${count("duplicate")} duplicate` : ""}
              </p>
            </div>
            <button type="button" aria-label="Remove file" onClick={() => onChange(null)} className="grid size-7 place-items-center rounded-full text-rf-muted hover:bg-rf-pill hover:text-rf-ink">
              <X className="size-3.5" />
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border border-rf-line">
            <div className="grid grid-cols-[1fr_1fr_5.625rem] gap-3 bg-rf-tile px-4 py-2 text-[0.7188rem] text-rf-muted">
              <span>Name</span>
              <span>Phone</span>
              <span>Status</span>
            </div>
            {value.rows.slice(0, 5).map((row, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_5.625rem] gap-3 border-t border-rf-line px-4 py-2 text-[0.75rem]">
                <span className="truncate">{row.contact.name || "—"}</span>
                <span className="truncate tabular-nums">{row.contact.phone}</span>
                <span className={cn(row.status === "ready" ? "text-rf-good" : "text-rf-warn")}>{row.status === "ready" ? "Ready" : row.status === "invalid" ? "Invalid" : "Duplicate"}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void read(e.dataTransfer.files[0]);
          }}
          className={cn("flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed px-5 py-6 transition-colors", over ? "border-rf-brand bg-rf-brand-softer" : error ? "border-rf-bad" : "border-rf-line-strong hover:bg-rf-tile")}
        >
          <span className="grid size-10 place-items-center rounded-xl bg-rf-tile text-rf-ink-2">
            <Upload className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] font-medium">Click or drop a CSV to upload</p>
            <p className="text-[0.75rem] text-rf-muted">Columns: name, phone, notes · up to 2,000 contacts</p>
          </div>
          <Button size="md" onClick={(e) => (e.stopPropagation(), input.current?.click())}>
            Browse files
          </Button>
        </div>
      )}
      <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => void read(e.target.files?.[0])} />
      {(problem || error) && <p className="px-0.5 text-[0.7188rem] text-rf-bad">{problem || error}</p>}
      <a href={SAMPLE_HREF} download="contacts-sample.csv" className="inline-block px-0.5 text-[0.75rem] text-rf-muted underline underline-offset-2 hover:text-rf-ink">
        Download sample CSV
      </a>
    </div>
  );
}
