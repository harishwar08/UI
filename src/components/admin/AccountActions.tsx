"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { rupees } from "@/lib/admin/format";

/**
 * What an admin can do to one account: allow the platform number, and add credits, either free
 * (a client trying it out, or clearing a test account) or for money the client paid directly.
 */
export function AccountActions({
  businessId,
  businessName,
  usesPlatformNumber,
}: {
  businessId: string;
  businessName: string;
  usesPlatformNumber: boolean;
}) {
  const router = useRouter();
  const [platform, setPlatform] = useState(usesPlatformNumber);
  const [savingPlatform, setSavingPlatform] = useState(false);
  const [kind, setKind] = useState<"free" | "paid">("free");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState("upi");
  const [ref, setRef] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "good" | "bad";
    text: string;
  } | null>(null);

  async function togglePlatform() {
    setSavingPlatform(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/admin/accounts/${businessId}/platform-number`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allowed: !platform }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok)
        throw new Error(
          body.error ?? "Couldn't save that just now. Try again.",
        );
      setPlatform(!platform);
      setMessage({
        tone: "good",
        text: !platform
          ? "Platform number switched on for everything."
          : "Platform number switched off. Test calls still work.",
      });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "bad", text: (err as Error).message });
    } finally {
      setSavingPlatform(false);
    }
  }

  const rupeesValue = Number(amount);
  const amountOk =
    Number.isInteger(rupeesValue) && rupeesValue >= 1 && rupeesValue <= 100_000;

  async function addCredits() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/accounts/${businessId}/credits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "free"
            ? { free: true, rupees: rupeesValue, note: note.trim() || null }
            : { rupees: rupeesValue, method, ref: ref.trim() || null },
        ),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        receipt?: string | null;
        balancePaise?: number;
      };
      if (!res.ok)
        throw new Error(body.error ?? "Couldn't add the credits. Try again.");
      setMessage({
        tone: "good",
        text:
          kind === "free"
            ? `Gave ₹${rupeesValue.toLocaleString("en-IN")} free credits. Balance now ${rupees(body.balancePaise)}.`
            : `Added ₹${rupeesValue.toLocaleString("en-IN")}. Receipt ${body.receipt ?? "made"}, balance now ${rupees(body.balancePaise)}.`,
      });
      setAmount("");
      setRef("");
      setNote("");
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setMessage({ tone: "bad", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 rounded-lg border border-neutral-800 bg-neutral-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold">
            Platform number for everything
          </div>
          <p className="text-xs text-neutral-400">
            On: campaigns, lead callbacks and Go live can use the platform
            number. Off: test calls only.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={platform}
          disabled={savingPlatform}
          onClick={togglePlatform}
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 disabled:opacity-60 ${
            platform
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-neutral-700 bg-neutral-900 text-neutral-300"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${platform ? "bg-emerald-600" : "bg-neutral-500"}`}
          />
          {savingPlatform ? "Saving…" : platform ? "On" : "Off"}
        </button>
      </div>

      <form
        className="grid gap-3 border-t border-neutral-800/70 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (amountOk) setConfirming(true);
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Add credits</div>
            <p className="text-xs text-neutral-400">
              {kind === "free"
                ? "Free, any amount: for a client trying the platform, or to clear a test account. No payment or receipt is made; the owner sees it in their credit history."
                : "For money the client paid you directly. They get a receipt, the same as an online top-up."}
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Kind of credits"
            className="inline-flex rounded-md border border-neutral-700 p-0.5 text-sm"
          >
            {(
              [
                ["free", "Free credits"],
                ["paid", "Client paid"],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={kind === id}
                onClick={() => {
                  setKind(id);
                  setConfirming(false);
                }}
                className={`rounded px-3 py-1 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 ${kind === id ? "bg-neutral-100 text-neutral-900" : "text-neutral-300 hover:bg-neutral-800"}`}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <div
          className={`grid gap-3 sm:items-end ${kind === "free" ? "sm:grid-cols-[8rem_minmax(0,1fr)_auto]" : "sm:grid-cols-[8rem_8rem_minmax(0,1fr)_auto]"}`}
        >
          <label
            className="grid gap-1 text-xs font-medium text-neutral-400"
            htmlFor="credit-amount"
          >
            Amount (₹)
            <input
              id="credit-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value.replace(/\D/g, ""));
                setConfirming(false);
              }}
              placeholder="500"
              className="w-full min-w-0 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700"
            />
          </label>
          {kind === "free" ? (
            <>
              <label
                className="grid gap-1 text-xs font-medium text-neutral-400"
                htmlFor="credit-note"
              >
                Note the owner sees, optional
                <input
                  id="credit-note"
                  value={note}
                  maxLength={120}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Free credits from Repeat Free"
                  className="w-full min-w-0 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700"
                />
              </label>
            </>
          ) : (
            <>
              <label
                className="grid gap-1 text-xs font-medium text-neutral-400"
                htmlFor="credit-method"
              >
                Paid by
                <select
                  id="credit-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700"
                >
                  <option value="upi">UPI</option>
                  <option value="bank">Bank transfer</option>
                  <option value="cash">Cash</option>
                </select>
              </label>
              <label
                className="grid gap-1 text-xs font-medium text-neutral-400"
                htmlFor="credit-ref"
              >
                Reference (UTR), optional
                <input
                  id="credit-ref"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  placeholder="4321…"
                  className="w-full min-w-0 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700"
                />
              </label>
            </>
          )}
          <button
            type="submit"
            disabled={!amountOk || busy}
            className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 disabled:opacity-40"
          >
            Add credits
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
          <span>Quick:</span>
          {[100, 250, 500, 1000, 2000].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setAmount(String(v));
                setConfirming(false);
              }}
              className="rounded-full border border-neutral-700 px-2.5 py-0.5 text-neutral-300 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500"
            >
              ₹{v.toLocaleString("en-IN")}
            </button>
          ))}
        </div>
        {confirming && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
            <span>
              {kind === "free"
                ? `Give ${businessName} ₹${rupeesValue.toLocaleString("en-IN")} in free credits?`
                : `Add ₹${rupeesValue.toLocaleString("en-IN")} to ${businessName}, paid by ${method === "bank" ? "bank transfer" : method.toUpperCase()}?`}
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-md border border-amber-500/40 bg-neutral-900 px-3 py-1 font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={addCredits}
                className="rounded-md bg-amber-600 px-3 py-1 font-medium text-white disabled:opacity-60"
              >
                {busy ? "Adding…" : "Yes, add it"}
              </button>
            </span>
          </div>
        )}
      </form>

      {message && (
        <p
          role="status"
          className={`rounded-md px-3 py-2 text-sm ${message.tone === "good" ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300"}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
