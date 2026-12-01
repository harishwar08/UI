"use client";

import { BookOpen, KeyRound, Plus, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useState } from "react";

import { Button, ButtonLink, IconButton } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { cellClass, CopyButton, EmptyState, Field, inputClass, MotionRow, shortDate, SkeletonRows, StatusPill, TableCard } from "./parts";

type ApiKey = { id: string; name: string; prefix: string; createdBy: string; createdAt: string; active: boolean };

const HEAD = ["Name", "API Key Prefix", "Created By", "Status", ""];
/** The reference shows its skeleton table for about half a second before the list lands. */
const FIRST_LOAD_MS = 450;

function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `rf_live_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * API keys. Keys aren't issued by the backend yet, so they live in this page's state; the flow
 * (name it, see the secret once, copy it, revoke it) is the one the real thing will have.
 */
export function ApiKeysTab({ owner }: { owner: string }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), FIRST_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, []);

  function close() {
    setCreating(false);
    setSecret(null);
    setName("");
  }

  function create(event: React.FormEvent) {
    event.preventDefault();
    const label = name.trim();
    if (!label) return;
    const value = newSecret();
    const key: ApiKey = { id: value.slice(-12), name: label, prefix: `${value.slice(0, 12)}…`, createdBy: owner, createdAt: new Date().toISOString(), active: true };
    setKeys((all) => [key, ...all]);
    setSecret(value);
  }

  function revoke(key: ApiKey) {
    setKeys((all) => all.filter((k) => k.id !== key.id));
    toast(`"${key.name}" revoked`);
  }

  if (!loading && keys.length === 0 && !creating) {
    return (
      <EmptyState
        icon={KeyRound}
        title="Let's create your first API key"
        body="Keys let your apps and agents talk to the RepeatFree platform."
        actions={
          <>
            <ButtonLink href="/docs" variant="outline" size="lg" icon={<BookOpen className="size-3.5" />}>
              Read docs
            </ButtonLink>
            <Button size="lg" icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>
              Create API key
            </Button>
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {keys.length > 0 && (
        <div className="flex justify-end">
          <Button icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>
            Create API key
          </Button>
        </div>
      )}
      <TableCard head={HEAD}>
        {loading ? (
          <SkeletonRows columns={4} rows={3} />
        ) : (
          <AnimatePresence initial={false}>
            {keys.map((key) => (
              <MotionRow key={key.id}>
                <td className={cellClass}>
                  <p className="font-medium text-rf-ink">{key.name}</p>
                  <p className="text-[0.7188rem] text-rf-muted">Created {shortDate(key.createdAt)}</p>
                </td>
                <td className={`${cellClass} font-mono text-[0.75rem] text-rf-ink-2`}>{key.prefix}</td>
                <td className={`${cellClass} text-rf-ink-2`}>{key.createdBy}</td>
                <td className={cellClass}>
                  <StatusPill tone="good">Active</StatusPill>
                </td>
                <td className={`${cellClass} w-12 text-right`}>
                  <IconButton label={`Revoke ${key.name}`} onClick={() => revoke(key)} className="size-7 hover:text-rf-bad">
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </td>
              </MotionRow>
            ))}
          </AnimatePresence>
        )}
      </TableCard>

      <Dialog
        open={creating}
        onClose={close}
        title={secret ? "Save your API key" : "Create API key"}
        description={secret ? "This is the only time the full key is shown. Store it somewhere safe." : "Name it after the app or server that will use it."}
        footer={
          secret ? (
            <Button onClick={close}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" form="create-api-key" disabled={!name.trim()}>
                Create key
              </Button>
            </>
          )
        }
      >
        {secret ? (
          <div className="flex items-center gap-2 rounded-lg border border-rf-line bg-rf-tile px-3 py-2.5">
            <code className="min-w-0 flex-1 break-all font-mono text-[0.75rem] text-rf-ink">{secret}</code>
            <CopyButton value={secret} label="Copy API key" />
          </div>
        ) : (
          <form id="create-api-key" onSubmit={create}>
            <Field label="Key name">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Production server" className={inputClass} />
            </Field>
          </form>
        )}
      </Dialog>
    </div>
  );
}
