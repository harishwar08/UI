"use client";

import { useState } from "react";

import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { Field, TextArea, TextInput } from "../deploy/kit/Field";
import { Select } from "../deploy/kit/Select";
import { Dropzone } from "./Dropzone";
import { folderNameProblem, uploadFiles, type KnowledgeBase } from "./upload";

type Agent = { id: string; name: string };

/**
 * "Create knowledge base": files dropped or browsed for, a folder name checked as it's typed, and a
 * short description. Create stays grey until all three are there.
 */
export function CreateKnowledgeDialog({ open, onClose, agents, onCreated }: { open: boolean; onClose: () => void; agents: Agent[]; onCreated: (kb: KnowledgeBase) => void }) {
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [agentId, setAgentId] = useState<string | null>(agents[0]?.id ?? null);
  const [busy, setBusy] = useState(false);

  const nameProblem = name ? folderNameProblem(name) : null;
  const ready = files.length > 0 && name && !nameProblem && description.trim() && agentId;

  function close() {
    onClose();
    window.setTimeout(() => {
      setFiles([]);
      setName("");
      setDescription("");
      setBusy(false);
    }, 250);
  }

  async function create() {
    if (!ready || !agentId) return;
    setBusy(true);
    const { done, error } = await uploadFiles(files, name, agentId);
    setBusy(false);
    if (error) toast(error, "error");
    if (!done.length) return;
    onCreated({ key: `${agentId}:${name}`, name, description: description.trim(), agentId, files: done, updatedAt: new Date().toISOString() });
    toast(`${name} created`);
    close();
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Create knowledge base"
      width="max-w-[36.25rem]"
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button size="lg" disabled={!ready || busy} onClick={() => void create()}>
            {busy ? "Creating…" : "Create"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Dropzone files={files} onChange={setFiles} />
        <Field label="Folder name" required error={nameProblem} hint="Lowercase letters, digits, hyphens, or underscores · 3–32 characters">
          {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="pricing-faq" invalid={Boolean(nameProblem)} className="h-10" />}
        </Field>
        <Field label="Description" required>
          {(id) => <TextArea id={id} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description" />}
        </Field>
        {agents.length > 1 && (
          <Field label="Agent" required>
            {(id) => <Select id={id} value={agentId} onChange={setAgentId} options={agents.map((a) => ({ value: a.id, label: a.name }))} />}
          </Field>
        )}
      </div>
    </Dialog>
  );
}
