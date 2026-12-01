"use client";

import { useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { BusinessMemberRole } from "@/lib/database.types";

import { secondaryButton } from "./parts";

export type TeamMember = { id: string; userId: string; name: string; email: string; role: BusinessMemberRole };

const ROLE: Record<BusinessMemberRole, { label: string; does: string }> = {
  owner: { label: "Owner", does: "Everything, including team, billing and settings" },
  manager: { label: "Manager", does: "Uses the dashboard; owner-only settings are locked" },
  staff: { label: "Staff", does: "Uses the dashboard; owner-only settings are locked" },
};

/** Everyone who can sign in to this business. Owners can remove anyone but themselves. */
export function TeamList({ members, currentUserId, canManage }: { members: TeamMember[]; currentUserId: string; canManage: boolean }) {
  const confirm = useConfirm();
  const [list, setList] = useState(members);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function remove(member: TeamMember) {
    const confirmed = await confirm({
      title: `Remove ${member.name || member.email}?`,
      message: "They can't open this business any more. Their login itself isn't deleted.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(member.id);
    setError("");
    try {
      const res = await fetch(`/api/business/members?id=${member.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not remove the teammate.");
      setList((l) => l.filter((m) => m.id !== member.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border">
        {list.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {member.name || member.email}
                {member.userId === currentUserId ? <span className="font-normal text-muted"> (you)</span> : null}
              </p>
              <p className="truncate text-xs text-muted">{member.email}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-right">
                <span className="block text-xs font-semibold text-ink">{ROLE[member.role]?.label ?? member.role}</span>
                <span className="hidden text-[11px] text-muted sm:block">{ROLE[member.role]?.does}</span>
              </span>
              {canManage && member.userId !== currentUserId ? (
                <button
                  type="button"
                  onClick={() => remove(member)}
                  disabled={busy === member.id}
                  className={`${secondaryButton} hover:border-danger hover:text-danger`}
                >
                  {busy === member.id ? "Removing…" : "Remove"}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
