"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { AiEmployee } from "@/lib/database.types";

interface EmployeeHeaderProps {
  employees: AiEmployee[];
  selectedEmployee: AiEmployee;
  onSelect: (id: string) => void;
  // Extra status badges shown after "Active Employee".
  badges?: ReactNode;
  // Links or buttons shown beside the employee selector.
  actions?: ReactNode;
}

// The selected AI employee's card, shared by the Knowledge base and Business Information pages.
export function EmployeeHeader({ employees, selectedEmployee, onSelect, badges, actions }: EmployeeHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-blue-800 text-white font-display text-2xl font-bold shadow-md">
          {selectedEmployee.name.charAt(0)}
        </div>

        <div>
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-bold text-ink">
              {selectedEmployee.name}
            </h2>
            <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              ● Active Employee
            </span>
            {badges}
          </div>
          <p className="text-xs text-muted mt-1">
            {selectedEmployee.description || "Voice Calling AI Employee"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {actions}
        {employees.length > 1 && (
          <select
            value={selectedEmployee.id}
            onChange={(e) => onSelect(e.target.value)}
            className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-ink shadow-xs outline-hidden focus:border-accent"
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} ({emp.status})
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

/* Knowledge belongs to an agent, so a business with none makes one in the Studio first. */
export function EmployeeSetupPending() {
  return (
    <div className="mx-auto max-w-xl space-y-3 rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
      <h3 className="font-display text-xl font-bold text-ink">Create your first agent</h3>
      <p className="text-sm text-muted">
        Give it a name, write what it says on a call and choose its voice. Then come back here to add what it should know.
      </p>
      <Link
        href="/dashboard/studio/agents"
        className="inline-block rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:opacity-90"
      >
        Go to Agents
      </Link>
    </div>
  );
}
