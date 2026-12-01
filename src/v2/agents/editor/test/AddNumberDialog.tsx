"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { TextInput } from "../../ui/controls";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    return res.ok ? { ok: true } : { ok: false, error: data?.error ?? "Something went wrong. Try again." };
  } catch {
    return { ok: false, error: "Could not reach the server. Try again." };
  }
}

/**
 * "Add a phone number · We'll send an OTP to verify this number": the Studio's test-phone check,
 * which rings the number and reads out a code to type here.
 */
export function AddNumberDialog({ open, onClose, onVerified }: { open: boolean; onClose: () => void; onVerified: (phone: string) => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const digits = phone.replace(/\D/g, "");
  const valid = digits.length === 10 || (digits.length === 12 && digits.startsWith("91"));

  const send = async () => {
    setBusy(true);
    setError("");
    const result = await post("/api/studio/test-phone", { phone });
    setBusy(false);
    if (!result.ok) return setError(result.error ?? "");
    setSent(true);
  };

  const verify = async () => {
    setBusy(true);
    setError("");
    const result = await post("/api/studio/test-phone/verify", { code });
    setBusy(false);
    if (!result.ok) return setError(result.error ?? "");
    onVerified(digits.slice(-10));
  };

  const spinner = busy ? <Loader2 className="size-3.5 animate-spin" /> : undefined;

  return (
    <Dialog open={open} onClose={onClose} title="Add a phone number" description={sent ? "We're calling you with a 6-digit code. Type it below." : "We'll send an OTP to verify this number"} width="max-w-[25rem]">
      <div className="space-y-3 pb-1">
        <TextInput aria-label="Phone number" value={phone} disabled={sent} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
        {sent && <TextInput aria-label="Code" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" />}
        {error && <p className="text-[0.7813rem] text-rf-bad">{error}</p>}
        <div className="flex justify-end">
          {sent ? (
            <Button disabled={code.length !== 6 || busy} onClick={verify} icon={spinner}>
              Verify
            </Button>
          ) : (
            <Button disabled={!valid || busy} onClick={send} icon={spinner}>
              Send OTP
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
