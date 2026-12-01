"use client";

import { Eye, EyeOff, LockKeyhole, Plus, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";

import { Button, IconButton } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { timeAgo } from "../ui/time";
import { cellClass, EmptyState, Field, inputClass, MotionRow, TableCard } from "./parts";

type Secret = { name: string; value: string; updatedAt: string };

const NAME_RULE = /^[A-Z][A-Z0-9_]{1,63}$/;

/**
 * Secrets your agents' tools can read by name, such as a CRM token. No backend stores them yet, so
 * they're kept in this page's state, masked unless revealed.
 */
export function SecretsTab() {
  const toast = useToast();
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [shown, setShown] = useState<string | null>(null);

  const nameError = name && !NAME_RULE.test(name) ? "Capital letters, digits and _ only, starting with a letter." : "";
  const taken = secrets.some((s) => s.name === name);

  function close() {
    setOpen(false);
    setName("");
    setValue("");
  }

  function add(event: React.FormEvent) {
    event.preventDefault();
    if (nameError || !value || taken) return;
    setSecrets((all) => [{ name, value, updatedAt: new Date().toISOString() }, ...all]);
    toast(`${name} added`);
    close();
  }

  function remove(secret: Secret) {
    setSecrets((all) => all.filter((s) => s.name !== secret.name));
    toast(`${secret.name} deleted`);
  }

  const dialog = (
    <Dialog
      open={open}
      onClose={close}
      title="Add secret"
      description="Tools reference it as {{secrets.NAME}}. The value is never shown in call logs."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="add-secret" disabled={!name || !value || Boolean(nameError) || taken}>
            Add secret
          </Button>
        </>
      }
    >
      <form id="add-secret" onSubmit={add} className="space-y-3">
        <Field label="Name" hint={nameError || (taken ? "A secret with this name already exists." : undefined)}>
          <input value={name} onChange={(e) => setName(e.target.value.toUpperCase().replace(/\s/g, "_"))} placeholder="CRM_API_TOKEN" className={`${inputClass} font-mono`} />
        </Field>
        <Field label="Value">
          <input value={value} onChange={(e) => setValue(e.target.value)} type="password" autoComplete="off" className={`${inputClass} font-mono`} />
        </Field>
      </form>
    </Dialog>
  );

  if (secrets.length === 0) {
    return (
      <>
        <EmptyState
          icon={LockKeyhole}
          title="No secrets yet"
          body="Store tokens and passwords your agents' tools need, without pasting them into prompts."
          actions={
            <Button size="lg" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
              Add secret
            </Button>
          }
        />
        {dialog}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
          Add secret
        </Button>
      </div>
      <TableCard head={["Name", "Value", "Updated", ""]}>
        <AnimatePresence initial={false}>
          {secrets.map((secret) => (
            <MotionRow key={secret.name}>
              <td className={`${cellClass} font-mono text-[0.75rem] font-medium text-rf-ink`}>{secret.name}</td>
              <td className={cellClass}>
                <span className="inline-flex items-center gap-1.5 font-mono text-[0.75rem] text-rf-ink-2">
                  {shown === secret.name ? secret.value : "•".repeat(12)}
                  <IconButton
                    label={shown === secret.name ? "Hide value" : "Show value"}
                    onClick={() => setShown(shown === secret.name ? null : secret.name)}
                    className="size-6"
                  >
                    {shown === secret.name ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </IconButton>
                </span>
              </td>
              <td className={`${cellClass} text-rf-muted`}>{timeAgo(secret.updatedAt)}</td>
              <td className={`${cellClass} w-12 text-right`}>
                <IconButton label={`Delete ${secret.name}`} onClick={() => remove(secret)} className="size-7 hover:text-rf-bad">
                  <Trash2 className="size-3.5" />
                </IconButton>
              </td>
            </MotionRow>
          ))}
        </AnimatePresence>
      </TableCard>
      {dialog}
    </div>
  );
}
