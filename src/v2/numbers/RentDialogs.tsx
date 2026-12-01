"use client";

import { Building2, Check, ChevronRight, Search, User } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { formatPhone } from "@/lib/format";
import type { KycView } from "@/lib/numbers/kyc";
import { Field, TextInput } from "../deploy/kit/Field";
import { errorOf, send } from "../deploy/kit/send";
import type { NumberChoice } from "../deploy/kit/types";

const TYPES = [
  { id: "individual", title: "Individual", text: "For personal / proprietorship KYC", icon: User, docs: ["PAN Card", "Aadhaar (via DigiLocker)"] },
  { id: "private_limited", title: "Company / Business", text: "For registered companies, LLPs, firms", icon: Building2, docs: ["Company PAN", "GST Registration Number"] },
];

/**
 * KYC on Vobiz, which registers numbers in the business's name: pick the verification type, confirm
 * the email, and continue on Vobiz's page; it sends the owner back here.
 */
export function KycDialog({ open, onClose, kyc, email: suggested }: { open: boolean; onClose: () => void; kyc: KycView; email: string }) {
  const toast = useToast();
  const [type, setType] = useState<string | null>(kyc.businessType);
  const [email, setEmail] = useState(kyc.email ?? suggested);
  const [busy, setBusy] = useState(false);

  async function start() {
    if (!type) return;
    setBusy(true);
    const answer = await send("/api/phone-numbers/kyc", "POST", { businessType: type, email });
    if (!answer.ok || typeof answer.data?.url !== "string") {
      setBusy(false);
      return toast(errorOf(answer, "Couldn't open the verification. Try again."), "error");
    }
    window.location.href = answer.data.url;
  }

  async function check() {
    setBusy(true);
    const answer = await send("/api/phone-numbers/kyc", "GET");
    setBusy(false);
    const status = (answer.data?.kyc as KycView | undefined)?.status;
    if (!answer.ok || !status) return toast(errorOf(answer, "Couldn't check. Try again."), "error");
    if (status === "verified") window.location.reload();
    else toast(status === "failed" ? "Verification failed. Check your details and try again." : "Not finished yet. Check again in a minute.", status === "failed" ? "error" : "info");
  }

  const stepIndex = type ? 1 : 0;
  return (
    <Dialog open={open} onClose={onClose} title="Verify your business" width="max-w-[27.5rem]">
      <div className="mb-5 flex items-center justify-between px-6">
        {["Type", "Verify", "Done"].map((label, i) => (
          <div key={label} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span className={cn("grid size-6 place-items-center rounded-full border text-[0.6875rem] font-medium transition-colors", i <= stepIndex ? "border-rf-brand text-rf-brand" : "border-rf-line-strong text-rf-subtle")}>{i + 1}</span>
              <span className={cn("text-[0.6875rem]", i <= stepIndex ? "text-rf-brand" : "text-rf-subtle")}>{label}</span>
            </div>
            {i < 2 && <span className={cn("mx-2 mb-4 h-px flex-1", i < stepIndex ? "bg-rf-brand" : "bg-rf-line")} />}
          </div>
        ))}
      </div>
      <h3 className="text-[0.9375rem] font-medium">Select Verification Type</h3>
      <p className="mt-0.5 text-[0.7813rem] text-rf-muted">Choose the type that applies to you to begin KYC verification.</p>
      <div className="mt-4 space-y-2.5">
        {TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setType(t.id)}
            className={cn("flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-[border-color,background-color]", type === t.id ? "border-rf-brand bg-rf-brand-softer" : "border-rf-line hover:bg-rf-tile")}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-rf-brand text-white">
              <t.icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.8438rem] font-medium">{t.title}</span>
              <span className="block text-[0.75rem] text-rf-muted">{t.text}</span>
              <span className="mt-2 flex flex-wrap gap-1.5">
                {t.docs.map((d) => (
                  <span key={d} className="inline-flex items-center gap-1 rounded-full bg-rf-brand-soft px-2 py-0.5 text-[0.6875rem] text-rf-brand">
                    <Check className="size-3" /> {d}
                  </span>
                ))}
              </span>
            </span>
            <ChevronRight className="mt-1 size-4 text-rf-subtle" />
          </button>
        ))}
      </div>
      {type && (
        <Field label="Email" className="mt-4">
          {(id) => <TextInput id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
      )}
      <div className="mt-5 flex items-center justify-end gap-2">
        {kyc.status === "pending" && (
          <Button variant="outline" disabled={busy} onClick={() => void check()}>
            I&apos;ve finished: check again
          </Button>
        )}
        <Button disabled={!type || !email.includes("@") || busy} onClick={() => void start()}>
          {busy ? "Opening…" : "Continue on Vobiz"}
        </Button>
      </div>
    </Dialog>
  );
}

type ForSale = { number: string; region: string };

/** Once verified: the numbers for sale, live from the phone company; buying takes the first month's rent. */
export function BuyDialog({ open, onClose, rentLabel, onBought }: { open: boolean; onClose: () => void; rentLabel: string; onBought: (n: NumberChoice) => void }) {
  const toast = useToast();
  const [digits, setDigits] = useState("");
  const [list, setList] = useState<ForSale[]>([]);
  const [loading, setLoading] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);

  async function load(query: string) {
    setLoading(true);
    const params = new URLSearchParams({ page: "1" });
    if (query.trim()) params.set("digits", query.trim());
    const answer = await send(`/api/phone-numbers/for-sale?${params}`, "GET");
    setLoading(false);
    if (!answer.ok || !Array.isArray(answer.data?.numbers)) return toast(errorOf(answer, "Couldn't load the numbers."), "error");
    setList(answer.data.numbers as ForSale[]);
  }

  useEffect(() => {
    if (!open) return;
    let gone = false;
    void send("/api/phone-numbers/for-sale?page=1", "GET").then((answer) => {
      if (!gone && answer.ok && Array.isArray(answer.data?.numbers)) setList(answer.data.numbers as ForSale[]);
    });
    return () => {
      gone = true;
    };
  }, [open]);

  async function buy(n: ForSale) {
    setBuying(n.number);
    const answer = await send("/api/phone-numbers/buy", "POST", { number: n.number });
    setBuying(null);
    const bought = answer.data?.number as { id: string; number: string; channels?: number } | undefined;
    if (!answer.ok || !bought) return toast(errorOf(answer, "Couldn't buy the number."), "error");
    toast(`${formatPhone(bought.number)} is yours`);
    onBought({ id: bought.id, number: bought.number, provider: "vobiz", agentId: null, incomingOn: true, status: "active", channels: bought.channels ?? 1 });
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Buy a number" description={`${rentLabel} a month from your credits. Ready straight away.`} width="max-w-[30rem]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load(digits);
        }}
        className="relative"
      >
        <Search className="absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-rf-muted" />
        <TextInput value={digits} onChange={(e) => setDigits(e.target.value)} placeholder="Search digits" className="pl-9" />
      </form>
      <div className="mt-3 max-h-72 space-y-0.5 overflow-y-auto">
        {loading && <p className="py-6 text-center text-[0.7813rem] text-rf-muted">Loading numbers…</p>}
        {!loading && list.length === 0 && <p className="py-6 text-center text-[0.7813rem] text-rf-muted">No numbers found.</p>}
        {list.map((n) => (
          <div key={n.number} className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-rf-tile">
            <span className="text-[0.8125rem] tabular-nums">
              {formatPhone(n.number)} <span className="ml-1 text-[0.7188rem] text-rf-muted">{n.region}</span>
            </span>
            <Button size="sm" disabled={buying !== null} onClick={() => void buy(n)}>
              {buying === n.number ? "Buying…" : "Buy"}
            </Button>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
