"use client";

import { ChevronDown, Eye, EyeOff, Info, Loader2, Server } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { ease } from "../motion";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { LineTabs } from "../ui/PillTabs";
import { Tooltip } from "../ui/Tooltip";

export type Connection = { id: string; name: string; host: string; port: number; username: string; basePath: string; folder: string };

const FIELD = "h-9 w-full rounded-full border border-rf-line bg-rf-card px-3 text-[0.8125rem] outline-none transition-colors placeholder:text-rf-subtle focus:border-rf-line-strong";
const TEST_MS = 900;

function Label({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1 text-[0.8125rem] text-rf-ink">
        {text}
        {hint && (
          <Tooltip label={hint} side="bottom">
            <Info className="size-3.5 text-rf-muted" />
          </Tooltip>
        )}
      </span>
      {children}
    </label>
  );
}

type Draft = { name: string; host: string; port: string; username: string; password: string; basePath: string; folder: string };
const EMPTY: Draft = { name: "", host: "", port: "22", username: "", password: "", basePath: "/", folder: "call-data/" };

/** "New connection": the SFTP server's details, tested before the Folder step; then where files go. */
export function NewConnectionDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (c: Connection) => void }) {
  const [step, setStep] = useState<"details" | "folder">("details");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [showPassword, setShowPassword] = useState(false);
  const [testing, setTesting] = useState(false);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const detailsDone = draft.host.trim() !== "" && draft.username.trim() !== "" && draft.password !== "" && Number(draft.port) > 0;

  const close = () => {
    onClose();
    setStep("details");
    setDraft(EMPTY);
    setTesting(false);
  };

  const testAndContinue = () => {
    setTesting(true);
    window.setTimeout(() => {
      setTesting(false);
      setStep("folder");
    }, TEST_MS);
  };

  const save = () => {
    onSave({
      id: `${Date.now()}`,
      name: draft.name.trim() || draft.host.trim(),
      host: draft.host.trim(),
      port: Number(draft.port),
      username: draft.username.trim(),
      basePath: draft.basePath || "/",
      folder: draft.folder,
    });
    close();
  };

  const footer =
    step === "details" ? (
      <>
        <Button variant="secondary" size="lg" onClick={close}>Cancel</Button>
        <Button size="lg" disabled={!detailsDone || testing} onClick={testAndContinue} icon={testing ? <Loader2 className="size-4 animate-spin" /> : undefined}>
          {testing ? "Testing" : "Test and continue"}
        </Button>
      </>
    ) : (
      <>
        <Button variant="secondary" size="lg" onClick={() => setStep("details")}>Back</Button>
        <Button size="lg" disabled={!draft.folder.trim()} onClick={save}>Save connection</Button>
      </>
    );

  return (
    <Dialog open={open} onClose={close} width="max-w-[46.875rem]" title="New connection" description="Your SFTP server's details. We test them before saving." footer={footer}>
      <LineTabs stretch value={step} onChange={(v) => (v === "details" || detailsDone) && setStep(v)} tabs={[{ value: "details", label: "Details" }, { value: "folder", label: "Folder" }]} className="[&>button]:text-[0.8125rem]" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: step === "folder" ? 12 : -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={ease.soft} className="space-y-4 pt-5">
          {step === "details" ? (
            <>
              <Label text="Type">
                <span className={`${FIELD} flex items-center gap-2`}>
                  <Server className="size-4 text-rf-ink-2" />
                  <span className="flex-1">SFTP</span>
                  <ChevronDown className="size-4 text-rf-muted" />
                </span>
              </Label>
              <Label text="Display name" hint="How this server is named across RepeatFree">
                <input className={FIELD} value={draft.name} onChange={set("name")} placeholder="Production SFTP" />
              </Label>
              <div className="grid grid-cols-[1fr_10rem] gap-5">
                <Label text="Host" hint="The server's address, without sftp://">
                  <input className={FIELD} value={draft.host} onChange={set("host")} placeholder="sftp.example.com" />
                </Label>
                <Label text="Port">
                  <input className={FIELD} type="number" min={1} max={65535} value={draft.port} onChange={set("port")} />
                </Label>
              </div>
              <div className="grid grid-cols-2 gap-5">
                <Label text="Username">
                  <input className={FIELD} value={draft.username} onChange={set("username")} placeholder="repeatfree-delivery" autoComplete="off" />
                </Label>
                <Label text="Password">
                  <span className="relative block">
                    <input className={`${FIELD} pr-10`} type={showPassword ? "text" : "password"} value={draft.password} onChange={set("password")} autoComplete="new-password" />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-rf-ink-2">
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </span>
                </Label>
              </div>
              <Label text="Base path" hint="The folder on the server that files are written under">
                <input className={FIELD} value={draft.basePath} onChange={set("basePath")} />
              </Label>
            </>
          ) : (
            <Label text="Folder" hint="Created under the base path if it does not exist">
              <input className={FIELD} value={draft.folder} onChange={set("folder")} placeholder="call-data/" />
            </Label>
          )}
        </motion.div>
      </AnimatePresence>
    </Dialog>
  );
}
