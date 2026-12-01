"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Card, fieldClass, primaryButton, secondaryButton, Soon } from "@/components/settings/parts";
import { formatRupees } from "@/lib/billing/credits";
import { formatPhone } from "@/lib/format";
import type { KycView } from "@/lib/numbers/kyc";
import type { NumberView } from "@/lib/numbers/numbers";

type Agent = { id: string; name: string };
type TestPhone = { phone: string | null; verified: boolean };

// Mirrors PROVIDERS in lib/numbers/numbers.ts, which is server-only.
const PROVIDERS = [
  { id: "vobiz", name: "Vobiz" },
  { id: "exotel", name: "Exotel" },
  { id: "plivo", name: "Plivo" },
  { id: "tata", name: "Tata Tele" },
  { id: "other", name: "Another company" },
];

// Mirrors AREAS in lib/numbers/buy.ts, which is server-only.
const AREAS = [
  { id: "", name: "All areas" },
  { id: "80", name: "Karnataka (080)" },
  { id: "79", name: "Gujarat (079)" },
];
// Mirrors BUSINESS_TYPES in lib/numbers/vobiz.ts, which is server-only.
const BUSINESS_TYPES = [
  { id: "individual", name: "Individual" },
  { id: "proprietorship", name: "Sole proprietorship" },
  { id: "partnership", name: "Partnership firm" },
  { id: "llp", name: "LLP" },
  { id: "private_limited", name: "Private limited company" },
  { id: "public_limited", name: "Public limited company" },
  { id: "trust", name: "Trust" },
  { id: "society", name: "Society" },
  { id: "huf", name: "HUF" },
  { id: "government", name: "Government body" },
];
// Days a bought number keeps working after its rent was due (RENT_GRACE_DAYS in buy.ts).
const RENT_GRACE_DAYS = 3;

const quiet = "text-xs font-semibold text-muted hover:text-ink disabled:opacity-50";

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: { error: "Could not reach the server. Try again." } };
  }
}

function providerName(id: string): string {
  return PROVIDERS.find((p) => p.id === id)?.name ?? "Phone company";
}

function channelsText(n: number): string {
  return `${n} channel${n === 1 ? "" : "s"}`;
}

// Who a number's calls ring: its agent, or the oldest agent without a number of its own, as the
// platform picks (lib/numbers/incoming.ts). Agents come oldest first.
function answeredBy(number: NumberView, numbers: NumberView[], agents: Agent[]): string | null {
  if (number.agentId) return agents.find((a) => a.id === number.agentId)?.name ?? null;
  const withNumber = new Set(numbers.filter((n) => n.status !== "new" && n.agentId).map((n) => n.agentId));
  return agents.find((a) => !withNumber.has(a.id))?.name ?? null;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/**
 * The business's own phone numbers: connect one from a phone company with its SIP login and test
 * it with a call to the owner's phone, or buy one from the live list (docs/11, steps 1–3). Then
 * pick the agent that calls from it and answers it.
 */
export function PhoneNumbers({
  initial,
  agents,
  canManage,
  testPhone: initialPhone,
  incomingAddress,
  connectOpen = false,
  sale,
  buyOpen = false,
}: {
  initial: NumberView[];
  agents: Agent[];
  canManage: boolean;
  testPhone: TestPhone;
  // Our engine's SIP address, where a phone company sends a number's incoming calls (LIVEKIT_SIP_URI).
  incomingAddress: string | null;
  // Opens "Connect a number" straight away (/dashboard/numbers?connect).
  connectOpen?: boolean;
  // A bought number's monthly rent, the business's credits, its KYC for buying numbers, and the
  // owner's email to suggest for it; null while buying isn't set up.
  sale: { rentPaise: number; balancePaise: number; kyc: KycView; email: string } | null;
  // Opens "Buy a number" straight away (/dashboard/numbers?buy).
  buyOpen?: boolean;
}) {
  const [numbers, setNumbers] = useState(initial);
  const [connecting, setConnecting] = useState(connectOpen && canManage);
  const [buying, setBuying] = useState(buyOpen && canManage && Boolean(sale) && !connectOpen);
  const [balance, setBalance] = useState(sale?.balancePaise ?? 0);
  const [justBought, setJustBought] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState(initialPhone);
  const [checkingFor, setCheckingFor] = useState<string | null>(null);

  const ringing = numbers.filter((n) => n.test?.status === "calling").map((n) => n.id);
  const ringingKey = ringing.join(",");

  // Follows a ringing test every 3 seconds until it's answered or fails.
  useEffect(() => {
    if (!ringingKey) return;
    const timer = setInterval(async () => {
      for (const id of ringingKey.split(",")) {
        const { ok, data } = await send(`/api/phone-numbers/${id}`, "GET");
        if (ok && data?.number) replace(data.number as NumberView);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [ringingKey]);

  function replace(number: NumberView) {
    setNumbers((all) => all.map((n) => (n.id === number.id ? number : n)));
  }

  const active = numbers.filter((n) => n.status === "active");
  const callsAtOnce = active.reduce((sum, n) => sum + n.channels, 0);

  return (
    <div className="mt-2 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={primaryButton}
          disabled={!canManage || connecting}
          onClick={() => {
            setConnecting(true);
            setBuying(false);
          }}
        >
          + Connect a number
        </button>
        {sale ? (
          <button
            type="button"
            className={secondaryButton}
            disabled={!canManage || buying}
            onClick={() => {
              setBuying(true);
              setConnecting(false);
              setJustBought(null);
            }}
          >
            Buy a number
          </button>
        ) : (
          <span className="inline-flex items-center gap-2">
            <button type="button" className={secondaryButton} disabled title="Buying a number here is coming soon">
              Buy a number
            </button>
            <Soon />
          </span>
        )}
        {active.length ? (
          <span className="text-sm text-muted">
            {active.length} number{active.length === 1 ? "" : "s"} live · {callsAtOnce} call{callsAtOnce === 1 ? "" : "s"} at once
          </span>
        ) : null}
      </div>

      {justBought ? (
        <p className="rounded-lg border border-accent/40 bg-accent-soft px-4 py-3 text-sm text-ink">
          {formatPhone(justBought)} is yours and ready. Your agents call from it now, and calls to it ring the agent under Calls for.
        </p>
      ) : null}

      {buying && sale ? (
        <BuyNumbers
          rentPaise={sale.rentPaise}
          balancePaise={balance}
          initialKyc={sale.kyc}
          email={sale.email}
          onCancel={() => setBuying(false)}
          onBought={(number) => {
            setNumbers((all) => [...all, number]);
            setBalance((b) => b - sale.rentPaise);
            setBuying(false);
            setJustBought(number.number);
          }}
        />
      ) : null}

      {!numbers.length && !connecting && !buying ? (
        <Card
          title="Your agents call from our shared number for now"
          description="One call at a time, and leads see our number. Buy a number here or connect your own, so leads see yours and you can make as many calls at once as your numbers have channels."
        >
          <p className="text-sm text-muted">
            {sale ? `A number bought here costs ${formatRupees(sale.rentPaise)} a month from your credits and is ready at once. ` : ""}
            To connect a number you already have, you need one from a phone company that gives a SIP login, such as Vobiz, Exotel, Plivo or Tata Tele. A number on a
            normal SIM card can&apos;t be connected.
          </p>
        </Card>
      ) : null}

      {connecting ? (
        <NumberForm
          title="Connect a number"
          submitLabel="Save and continue"
          onCancel={() => setConnecting(false)}
          onSubmit={async (fields) => {
            const { ok, data } = await send("/api/phone-numbers", "POST", fields);
            if (!ok || !data?.number) return String(data?.error ?? "Couldn't save the number. Try again.");
            setNumbers((all) => [...all, data.number as NumberView]);
            setConnecting(false);
            return null;
          }}
        />
      ) : null}

      {numbers.map((number) => (
        <NumberCard
          key={number.id}
          number={number}
          agents={agents}
          answeredBy={answeredBy(number, numbers, agents)}
          incomingAddress={incomingAddress}
          canManage={canManage}
          testPhone={testPhone}
          checkingPhone={checkingFor === number.id}
          onCheckPhone={() => setCheckingFor(number.id)}
          onChange={replace}
          onRemoved={() => setNumbers((all) => all.filter((n) => n.id !== number.id))}
          phoneCheck={
            checkingFor === number.id ? (
              <PhoneCheck
                onCancel={() => setCheckingFor(null)}
                onChecked={(phone) => {
                  setTestPhone({ phone, verified: true });
                  setCheckingFor(null);
                }}
              />
            ) : null
          }
        />
      ))}
    </div>
  );
}

type ForSale = { number: string; region: string };

/**
 * "Buy a number": the numbers for sale, live from the phone company, in pages of up to 100. Pick
 * an area or type digits to look for. The business verifies its KYC on Vobiz's page once, before
 * its first number. Buy takes the first month from credits, after a confirm.
 */
function BuyNumbers({
  rentPaise,
  balancePaise,
  initialKyc,
  email,
  onBought,
  onCancel,
}: {
  rentPaise: number;
  balancePaise: number;
  initialKyc: KycView;
  email: string;
  onBought: (number: NumberView) => void;
  onCancel: () => void;
}) {
  const [kyc, setKyc] = useState(initialKyc);
  const verified = kyc.status === "verified";
  const [area, setArea] = useState("");
  const [digits, setDigits] = useState("");
  const [list, setList] = useState<ForSale[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<ForSale | null>(null);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState("");
  const confirmBox = useRef<HTMLDivElement>(null);
  const short = balancePaise < rentPaise;

  // The confirm sits above the list, so a number picked far down brings it into view.
  useEffect(() => {
    if (picked) confirmBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [picked]);

  function show(next: number, { ok, data }: Awaited<ReturnType<typeof send>>) {
    setLoading(false);
    if (!ok || !Array.isArray(data?.numbers)) return setError(String(data?.error ?? "Couldn't load the numbers. Try again."));
    const found = data.numbers as ForSale[];
    setList((all) => (next === 1 ? found : [...all, ...found.filter((n) => !all.some((a) => a.number === n.number))]));
    setPage(next);
    setMore(Boolean(data.more));
  }

  async function load(next: number) {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(next) });
    if (area) query.set("area", area);
    if (digits.trim()) query.set("digits", digits.trim());
    show(next, await send(`/api/phone-numbers/for-sale?${query}`, "GET"));
  }

  // The first page as the list opens.
  useEffect(() => {
    let gone = false;
    void send("/api/phone-numbers/for-sale?page=1", "GET").then((answer) => {
      if (!gone) show(1, answer);
    });
    return () => {
      gone = true;
    };
  }, []);

  async function buy() {
    if (!picked) return;
    setBuying(true);
    setBuyError("");
    const { ok, data } = await send("/api/phone-numbers/buy", "POST", { number: picked.number });
    setBuying(false);
    if (!ok || !data?.number) {
      setBuyError(String(data?.error ?? "Couldn't buy the number. Try again."));
      // It's gone: take it off the list.
      if (/just bought/.test(String(data?.error ?? ""))) setList((all) => all.filter((n) => n.number !== picked.number));
      return;
    }
    onBought(data.number as NumberView);
  }

  const label = "block space-y-1 text-xs font-semibold text-muted";
  return (
    <Card
      title="Buy a number"
      description={`Pick any number below. It costs ${formatRupees(rentPaise)} a month from your credits: the first month when you buy, then every month. It carries 1 call at a time and is ready straight away, for calls out and calls in.`}
    >
      <div className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setPicked(null);
            void load(1);
          }}
        >
          <label className={label}>
            <span>Area</span>
            <select className={`${fieldClass} min-w-0`} value={area} onChange={(e) => setArea(e.target.value)}>
              {AREAS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            <span className="block">Digits you&apos;d like (optional)</span>
            <input className={`${fieldClass} sm:w-56`} inputMode="numeric" placeholder="e.g. 6640" value={digits} onChange={(e) => setDigits(e.target.value)} />
          </label>
          <button type="submit" className={secondaryButton} disabled={loading}>
            Search
          </button>
          <button type="button" className={`${quiet} py-2`} onClick={onCancel}>
            Close
          </button>
        </form>

        {verified ? (
          <p className="text-sm text-muted">Your business is verified for buying numbers{kyc.name ? ` (${kyc.name})` : ""}.</p>
        ) : (
          <VerifyBusiness kyc={kyc} email={email} onKyc={setKyc} />
        )}

        {short ? (
          <p className="text-sm text-warn">
            You have {formatRupees(balancePaise)} in credits, and a number needs {formatRupees(rentPaise)}.{" "}
            <Link href="/dashboard/usage#buy" className="font-semibold underline">
              Add credits
            </Link>{" "}
            to buy one.
          </p>
        ) : null}

        {picked ? (
          <div ref={confirmBox} className="space-y-3 rounded-xl border border-accent/40 bg-background p-4">
            <p className="text-sm text-ink">
              Buy <span className="font-semibold">{formatPhone(picked.number)}</span>
              {picked.region ? ` (${picked.region})` : ""} for {formatRupees(rentPaise)} a month? {formatRupees(rentPaise)} comes out of your credits now, then
              every month until you stop renting it.
            </p>
            {!verified ? <p className="text-sm text-warn">Verify your business above first. Then you can buy it.</p> : null}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={primaryButton} onClick={buy} disabled={buying || short || !verified}>
                {buying ? "Buying…" : `Buy for ${formatRupees(rentPaise)}`}
              </button>
              <button type="button" className={quiet} onClick={() => setPicked(null)} disabled={buying}>
                Cancel
              </button>
              {buyError ? <p className="text-sm text-danger">{buyError}</p> : null}
            </div>
          </div>
        ) : null}

        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {!loading && !error && !list.length ? <p className="text-sm text-muted">No numbers for sale match that. Try other digits or another area.</p> : null}

        {list.length ? (
          <ul className="grid max-h-[28rem] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((n) => (
              <li
                key={n.number}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${picked?.number === n.number ? "border-accent" : "border-border"}`}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tabular-nums text-ink">{formatPhone(n.number)}</span>
                  {n.region ? <span className="block text-xs text-muted">{n.region}</span> : null}
                </span>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={buying}
                  onClick={() => {
                    setPicked(n);
                    setBuyError("");
                  }}
                >
                  Buy
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {loading ? <p className="text-sm text-muted">Loading numbers…</p> : null}
          {!loading && more ? (
            <button type="button" className={secondaryButton} onClick={() => load(page + 1)}>
              Show more
            </button>
          ) : null}
          {list.length ? <span className="text-xs text-muted">{list.length} numbers shown</span> : null}
        </div>
      </div>
    </Card>
  );
}

/**
 * Before its first number, the business's KYC on Vobiz's own page: a number is registered in the
 * buyer's name. Starting it sends the owner there; Vobiz sends them back to this page.
 */
function VerifyBusiness({ kyc, email: suggested, onKyc }: { kyc: KycView; email: string; onKyc: (kyc: KycView) => void }) {
  const [businessType, setBusinessType] = useState(kyc.businessType ?? "");
  const [email, setEmail] = useState(kyc.email ?? suggested);
  const [editing, setEditing] = useState(kyc.status === "none" || kyc.status === "failed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start(fields: { businessType: string; email: string }) {
    setBusy(true);
    setError("");
    const { ok, data } = await send("/api/phone-numbers/kyc", "POST", fields);
    if (!ok || typeof data?.url !== "string") {
      setBusy(false);
      return setError(String(data?.error ?? "Couldn't open the verification. Try again."));
    }
    window.location.href = data.url;
  }

  async function check() {
    setBusy(true);
    setError("");
    const { ok, data } = await send("/api/phone-numbers/kyc", "GET");
    setBusy(false);
    if (!ok || !data?.kyc) return setError(String(data?.error ?? "Couldn't check. Try again."));
    const next = data.kyc as KycView;
    onKyc(next);
    if (next.status === "pending") setError("Not finished yet. If you've just done it, check again in a minute.");
    if (next.status === "failed") setEditing(true);
  }

  const label = "block space-y-1 text-xs font-semibold text-muted";
  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <p className="text-sm font-semibold text-ink">First, verify your business</p>
      <p className="text-sm text-muted">
        A number is registered in your business&apos;s name, so our phone company, Vobiz, checks your KYC once, before your first number. It takes a few minutes on
        Vobiz&apos;s page, with OTPs and no uploads: PAN and Aadhaar (through DigiLocker) for an individual, PAN and GSTIN for a company.
      </p>
      {kyc.status === "failed" ? <p className="text-sm text-danger">Vobiz couldn&apos;t verify the details last time. Check them and try again.</p> : null}
      {kyc.status === "pending" && !editing ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={busy}
            onClick={() => start({ businessType: kyc.businessType ?? businessType, email: kyc.email ?? email })}
          >
            Continue on Vobiz
          </button>
          <button type="button" className={secondaryButton} disabled={busy} onClick={check}>
            I&apos;ve finished: check again
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => setEditing(true)}>
            Change details
          </button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void start({ businessType, email });
          }}
        >
          <label className={label}>
            <span className="block">Your business is</span>
            <select className={`${fieldClass} min-w-0`} value={businessType} onChange={(e) => setBusinessType(e.target.value)} required>
              <option value="" disabled>
                Choose one
              </option>
              {BUSINESS_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            <span className="block">Email for Vobiz</span>
            <input className={`${fieldClass} sm:w-64`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <button type="submit" className={primaryButton} disabled={busy || !businessType}>
            {busy ? "Opening…" : "Verify on Vobiz"}
          </button>
          {kyc.status === "pending" ? (
            <button type="button" className={`${quiet} py-2`} disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </button>
          ) : null}
        </form>
      )}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

type FormFields = {
  number?: string;
  channels: number;
  provider: string;
  sipAddress: string;
  sipUsername: string;
  sipPassword: string;
  transport: NumberView["transport"];
};

function NumberForm({
  title,
  submitLabel,
  existing,
  onSubmit,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  existing?: NumberView;
  // Answers the error to show, or null when it worked.
  onSubmit: (fields: FormFields) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [number, setNumber] = useState("");
  const [provider, setProvider] = useState(existing?.provider ?? "vobiz");
  const [sipAddress, setSipAddress] = useState(existing?.sipAddress ?? "");
  const [sipUsername, setSipUsername] = useState(existing?.sipUsername ?? "");
  const [sipPassword, setSipPassword] = useState("");
  const [channels, setChannels] = useState(String(existing?.channels ?? 1));
  const [transport, setTransport] = useState<NumberView["transport"]>(existing?.transport ?? "tcp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields: FormFields = { channels: Number(channels), provider, sipAddress, sipUsername, sipPassword, transport };
    if (!existing) fields.number = number;
    const problem = await onSubmit(fields);
    setBusy(false);
    if (problem) setError(problem);
  }

  const label = "block space-y-1 text-xs font-semibold text-muted";
  return (
    <Card title={title} description="From your phone company's dashboard, where it shows your number's SIP trunk or SIP login.">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {!existing ? (
          <label className={label}>
            <span>Your number</span>
            <input className={fieldClass} inputMode="tel" placeholder="080 1234 5678" value={number} onChange={(e) => setNumber(e.target.value)} required />
          </label>
        ) : null}
        <label className={label}>
          <span>Phone company</span>
          <select className={fieldClass} value={provider} onChange={(e) => setProvider(e.target.value)}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          <span>SIP domain</span>
          <input className={fieldClass} placeholder="xxxx.sip.vobiz.ai" value={sipAddress} onChange={(e) => setSipAddress(e.target.value)} required />
        </label>
        <label className={label}>
          <span>SIP username</span>
          <input className={fieldClass} autoComplete="off" value={sipUsername} onChange={(e) => setSipUsername(e.target.value)} />
        </label>
        <label className={label}>
          <span>SIP password</span>
          <input
            className={fieldClass}
            type="password"
            autoComplete="new-password"
            placeholder={existing?.hasPassword ? "Saved. Leave empty to keep it" : ""}
            value={sipPassword}
            onChange={(e) => setSipPassword(e.target.value)}
          />
        </label>
        <label className={label}>
          <span>Channels (calls at once)</span>
          <input className={fieldClass} type="number" min={1} max={50} value={channels} onChange={(e) => setChannels(e.target.value)} required />
          <span className="block font-normal">As many as your plan with the phone company allows.</span>
        </label>
        <label className={label}>
          <span>Connection</span>
          <select className={fieldClass} value={transport} onChange={(e) => setTransport(e.target.value as NumberView["transport"])}>
            <option value="tcp">TCP (works for most)</option>
            <option value="udp">UDP</option>
            <option value="auto">Automatic</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </button>
          <button type="button" className={quiet} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
        </div>
      </form>
    </Card>
  );
}

function StatusBadge({ number }: { number: NumberView }) {
  const [text, tone] =
    number.status === "paused"
      ? ["Paused", "border-warn/40 text-warn"]
      : number.status === "active"
        ? ["Active", "border-accent/40 bg-accent-soft text-ink"]
        : ["Needs a test call", "border-border text-muted"];
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>{text}</span>;
}

function NumberCard({
  number,
  agents,
  answeredBy,
  incomingAddress,
  canManage,
  testPhone,
  checkingPhone,
  phoneCheck,
  onCheckPhone,
  onChange,
  onRemoved,
}: {
  number: NumberView;
  agents: Agent[];
  answeredBy: string | null;
  incomingAddress: string | null;
  canManage: boolean;
  testPhone: TestPhone;
  checkingPhone: boolean;
  phoneCheck: React.ReactNode;
  onCheckPhone: () => void;
  onChange: (number: NumberView) => void;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function patch(fields: Record<string, unknown>): Promise<string | null> {
    const { ok, data } = await send(`/api/phone-numbers/${number.id}`, "PATCH", fields);
    if (!ok || !data?.number) return String(data?.error ?? "Couldn't save that. Try again.");
    onChange(data.number as NumberView);
    return null;
  }

  async function test() {
    if (!testPhone.verified) return onCheckPhone();
    setBusy(true);
    setError("");
    const { ok, data } = await send(`/api/phone-numbers/${number.id}/test`, "POST");
    setBusy(false);
    if (data?.needsPhone) return onCheckPhone();
    if (!ok || !data?.number) return setError(String(data?.error ?? "Couldn't start the test. Try again."));
    onChange(data.number as NumberView);
  }

  async function setRenting(stop: boolean) {
    setBusy(true);
    setError((await patch({ stopRenting: stop })) ?? "");
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    setError("");
    const { ok, data } = await send(`/api/phone-numbers/${number.id}`, "DELETE");
    setBusy(false);
    if (!ok) return setError(String(data?.error ?? "Couldn't remove the number. Try again."));
    onRemoved();
  }

  const testing = number.test?.status === "calling";
  return (
    <Card
      title={formatPhone(number.number)}
      description={`${number.source === "bought" ? `Bought here · ${formatRupees(number.rentPaise)} a month` : providerName(number.provider)} · ${channelsText(number.channels)}${number.inUse ? ` · ${number.inUse} on a call now` : ""}`}
      badge={<StatusBadge number={number} />}
    >
      <div className="space-y-4">
        <label className="grid gap-1 text-sm sm:flex sm:items-center sm:gap-3">
          <span className="font-semibold text-ink">Calls for</span>
          <select
            // min-w-0: a select is as wide as its longest option otherwise, wider than a phone.
            className={`${fieldClass} min-w-0 sm:w-80`}
            value={number.agentId ?? ""}
            disabled={!canManage || busy}
            onChange={async (e) => {
              setBusy(true);
              setError((await patch({ agentId: e.target.value || null })) ?? "");
              setBusy(false);
            }}
          >
            <option value="">Any agent without its own number</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </label>

        {number.status !== "active" && !testing && number.test?.status !== "failed" ? (
          <p className="text-sm text-muted">Test the number first: we ring your phone from it, and once you pick up, your agents can call from it.</p>
        ) : null}
        {testing ? (
          <p className="text-sm text-ink">
            Ringing your phone{testPhone.phone ? ` (${testPhone.phone})` : ""} from this number… Pick up to finish the test.
          </p>
        ) : null}
        {number.test?.status === "failed" && number.test.error ? <p className="text-sm text-danger">{number.test.error}</p> : null}
        {number.test?.status === "passed" && number.test.at ? (
          <p className="text-sm text-muted">Test call answered on {new Date(number.test.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.</p>
        ) : null}

        {number.source === "bought" ? <Rent number={number} /> : null}

        {number.status === "active" ? (
          <IncomingCalls
            number={number}
            answeredBy={answeredBy}
            address={incomingAddress}
            canManage={canManage}
            onSwitch={(on) => patch({ incomingOn: on })}
          />
        ) : null}

        {checkingPhone ? phoneCheck : null}

        {editing ? (
          <NumberForm
            title="Change the connection"
            submitLabel="Save"
            existing={number}
            onCancel={() => setEditing(false)}
            onSubmit={async (fields) => {
              const problem = await patch(fields);
              if (!problem) setEditing(false);
              return problem;
            }}
          />
        ) : null}

        {canManage ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={number.status === "active" ? secondaryButton : primaryButton} onClick={test} disabled={busy || testing || checkingPhone}>
              {testing ? "Ringing…" : "Test my number"}
            </button>
            {testPhone.verified && number.test?.status === "failed" ? (
              <button type="button" className={quiet} onClick={onCheckPhone} disabled={busy || checkingPhone}>
                Ring a different phone
              </button>
            ) : null}
            {number.source !== "bought" ? (
              <button type="button" className={quiet} onClick={() => setEditing(true)} disabled={busy || editing}>
                Change connection
              </button>
            ) : null}
            {number.source === "bought" ? (
              <button type="button" className={quiet} onClick={() => setRenting(!number.rentEndsAt)} disabled={busy}>
                {number.rentEndsAt ? "Keep renting" : "Stop renting"}
              </button>
            ) : (
              <button type="button" className={quiet} onClick={remove} disabled={busy || number.inUse > 0}>
                Remove
              </button>
            )}
            {error ? <p className="text-sm text-danger">{error}</p> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** A bought number's rent: when it's next due, whether it's late or paused, or when it ends. */
function Rent({ number }: { number: NumberView }) {
  const rent = formatRupees(number.rentPaise);
  if (number.rentEndsAt) {
    return (
      <p className="text-sm text-muted">
        You stopped renting this number. It works until {shortDate(number.rentEndsAt)}, then leaves your account and no more rent is taken.
      </p>
    );
  }
  if (!number.nextRentAt) return null;
  const due = Date.parse(number.nextRentAt);
  if (number.status === "paused") {
    return <p className="text-sm text-warn">Paused: the rent of {rent} is due. Add credits and the number works again within a minute.</p>;
  }
  if (number.rentLate) {
    const pausesOn = new Date(due + RENT_GRACE_DAYS * 86_400_000).toISOString();
    return (
      <p className="text-sm text-warn">
        The rent of {rent} was due on {shortDate(number.nextRentAt)}. Add credits by {shortDate(pausesOn)}, or calls from this number pause.
      </p>
    );
  }
  return (
    <p className="text-sm text-muted">
      Next rent: {rent} on {shortDate(number.nextRentAt)}, from your credits.
    </p>
  );
}

/** Checks the phone the test rings, as the Studio's test calls do: a call reads out a code to type here. */
/** Who answers calls to a live number, and, for a connected one, where its phone company must send them. */
function IncomingCalls({
  number,
  answeredBy,
  address,
  canManage,
  onSwitch,
}: {
  number: NumberView;
  answeredBy: string | null;
  address: string | null;
  canManage: boolean;
  onSwitch: (on: boolean) => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Vobiz refuses every call (SIP 404) when the address has "sip:" in front or goes over TCP (26 Nov).
  const vobiz = number.provider === "vobiz";
  const shownAddress = address && vobiz ? address.replace(/^sips?:/i, "") : address;

  async function flip() {
    setBusy(true);
    setError((await onSwitch(!number.incomingOn)) ?? "");
    setBusy(false);
  }

  return (
    <div className="space-y-3 rounded-lg bg-background p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-foreground">
          <span className="font-semibold text-ink">Incoming calls: </span>
          {!number.incomingOn
            ? "Turned off. People who ring this number aren't answered. Your agents still call from it."
            : answeredBy
              ? `${answeredBy} answers when someone rings this number.`
              : "No agent answers this number yet. Choose one under Calls for."}
        </p>
        {canManage ? (
          <button
            type="button"
            role="switch"
            aria-checked={number.incomingOn}
            aria-label="Answer incoming calls"
            onClick={flip}
            disabled={busy}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${number.incomingOn ? "border-accent bg-accent" : "border-border bg-surface"}`}
          >
            <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${number.incomingOn ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        ) : null}
      </div>
      {error ? <p className="text-danger">{error}</p> : null}

      {number.source !== "bought" && shownAddress ? (
        <>
          <p className="text-muted">
            For calls to reach your agent, ask {providerName(number.provider)} to send this number&apos;s incoming calls to this SIP address
            {vobiz ? " (enter it without sip: in front, and choose UDP)" : ""}:
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="break-all rounded-md border border-border bg-surface px-2 py-1 text-xs text-ink">{shownAddress}</code>
            <CopyButton text={shownAddress} />
          </div>
        </>
      ) : null}

      {number.incomingOn ? <Forwarding target={number.number} /> : null}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={quiet}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

type Network = "jio" | "airtel" | "vi" | "bsnl";
type ForwardMode = "all" | "missed";
type DialCode = { what: string; code: string };

/**
 * The codes an owner dials on their main mobile so its calls ring this number's agent: every call,
 * or only the ones they miss (busy, no answer, switched off). Jio uses its own codes (*401 and on,
 * checked on a Jio phone 26 Nov); Airtel, Vi and BSNL use the standard GSM ones.
 */
function forwardingCodes(network: Network, mode: ForwardMode, target: string): { on: DialCode[]; off: DialCode[] } {
  if (network === "jio") {
    return mode === "all"
      ? { on: [{ what: "Every call", code: `*401*${target}` }], off: [{ what: "Turn it off", code: "*402" }] }
      : {
          on: [
            { what: "When you don't answer", code: `*405*${target}` },
            { what: "When you're on another call", code: `*403*${target}` },
            { what: "When your phone is off or out of coverage", code: `*409*${target}` },
          ],
          off: [
            { what: "Stop for unanswered calls", code: "*406" },
            { what: "Stop for busy", code: "*404" },
            { what: "Stop for phone off", code: "*410" },
          ],
        };
  }
  return mode === "all"
    ? { on: [{ what: "Every call", code: `**21*${target}#` }], off: [{ what: "Turn it off", code: "##002#" }] }
    : {
        on: [
          { what: "When you don't answer", code: `**61*${target}#` },
          { what: "When you're on another call", code: `**67*${target}#` },
          { what: "When your phone is off or out of coverage", code: `**62*${target}#` },
        ],
        off: [{ what: "Turn all of it off", code: "##002#" }],
      };
}

/** "Forward your main number here": the owner keeps their number, and its calls reach the agent. */
function Forwarding({ target }: { target: string }) {
  const [network, setNetwork] = useState<Network>("jio");
  const [mode, setMode] = useState<ForwardMode>("missed");
  // Indian phones dial a landline-style 0 + 10 digits; other numbers go as written.
  const dialTarget = target.startsWith("+91") && target.length === 13 ? `0${target.slice(3)}` : target;
  const codes = forwardingCodes(network, mode, dialTarget);

  const row = (c: DialCode) => (
    <li key={c.code} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 text-muted">{c.what}</span>
      <code className="rounded-md border border-border bg-surface px-2 py-1 text-xs tabular-nums text-ink">{c.code}</code>
      <CopyButton text={c.code} />
      <a className={`${quiet} sm:hidden`} href={`tel:${encodeURIComponent(c.code)}`}>
        Dial
      </a>
    </li>
  );

  return (
    <details className="group rounded-md border border-border bg-surface p-3">
      <summary className="cursor-pointer select-none font-semibold text-ink">Forward your main number to this one</summary>
      <div className="mt-3 space-y-3">
        <p className="text-muted">
          Keep giving customers your usual mobile number. Dial these codes on that phone, and its calls ring your agent on {formatPhone(target)}.
        </p>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-muted">Your main number&apos;s network</span>
            <select className={`${fieldClass} min-w-0 sm:w-44`} value={network} onChange={(e) => setNetwork(e.target.value as Network)}>
              <option value="jio">Jio</option>
              <option value="airtel">Airtel</option>
              <option value="vi">Vi</option>
              <option value="bsnl">BSNL</option>
            </select>
          </label>
          <fieldset className="grid gap-1">
            <legend className="text-xs font-semibold text-muted">Which calls</legend>
            <div className="flex flex-wrap gap-3 pt-1">
              <label className="flex items-center gap-1.5">
                <input type="radio" name={`mode-${target}`} checked={mode === "missed"} onChange={() => setMode("missed")} />
                Only calls I miss
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name={`mode-${target}`} checked={mode === "all"} onChange={() => setMode("all")} />
                Every call
              </label>
            </div>
          </fieldset>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink">Turn it on</p>
          <ul className="space-y-1.5">{codes.on.map(row)}</ul>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink">Turn it off later</p>
          <ul className="space-y-1.5">{codes.off.map(row)}</ul>
        </div>
        <p className="text-xs text-muted">
          {mode === "missed"
            ? "Your phone rings first; if you don't pick up in about 20 seconds, your agent answers."
            : "Your phone won't ring at all; your agent answers every call."}{" "}
          Your network texts you when it&apos;s on. To test, ring your main number from another phone. If a code doesn&apos;t work, use your
          phone&apos;s Settings → Calls → Call forwarding.
        </p>
      </div>
    </details>
  );
}

function PhoneCheck({ onChecked, onCancel }: { onChecked: (masked: string) => void; onCancel: () => void }) {
  const [number, setNumber] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendCode() {
    setBusy(true);
    setError("");
    const { ok, data } = await send("/api/studio/test-phone", "POST", { phone: number });
    setBusy(false);
    if (!ok) return setError(String(data?.error ?? "Couldn't send a code. Try again."));
    setCodeSent(true);
    setCode("");
  }

  async function checkCode() {
    setBusy(true);
    setError("");
    const { ok, data } = await send("/api/studio/test-phone/verify", "POST", { code });
    setBusy(false);
    if (!ok) return setError(String(data?.error ?? "Couldn't check the code. Try again."));
    onChecked(String(data?.phone ?? ""));
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <p className="text-sm text-foreground">
        First, check the mobile the test should ring. We&apos;ll call it once and read out a 6-digit code for you to type here.
      </p>
      {!codeSent ? (
        <div className="flex flex-wrap gap-2">
          <input aria-label="Your mobile number" inputMode="tel" value={number} placeholder="98765 43210" onChange={(e) => setNumber(e.target.value)} className={`${fieldClass} max-w-56`} />
          <button type="button" onClick={sendCode} disabled={busy || !number.trim()} className={primaryButton}>
            {busy ? "Calling…" : "Call me with a code"}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="The 6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            maxLength={6}
            placeholder="123456"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${fieldClass} w-32 text-center tracking-[0.3em]`}
          />
          <button type="button" onClick={checkCode} disabled={busy || code.length !== 6} className={primaryButton}>
            {busy ? "Checking…" : "Check code"}
          </button>
          <button type="button" onClick={sendCode} disabled={busy} className={quiet}>
            Call me again
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className={quiet}>
          Cancel
        </button>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    </div>
  );
}
