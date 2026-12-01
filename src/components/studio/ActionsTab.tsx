"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useState } from "react";

import { FieldIssues, Row, Section, SmallButton, TextArea, Toggle, input } from "@/components/studio/fields";
import { LIMITS, type AgentConfig, type TransferRule } from "@/lib/studio/agent-config";
import type { CompileIssue } from "@/lib/studio/compile";
import type { IntegrationState, StudioAgentView } from "@/lib/studio/load";
import { maskedPhone, transferNumber } from "@/lib/studio/transfer-rules";

type Actions = AgentConfig["actions"];
type NumberItem = { phone: string; verified: boolean; codeSent: boolean };
type Numbers = { numbers: NumberItem[]; ready: boolean; testPhone: { phone: string; masked: string } | null };

const primary = "rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-surface transition hover:opacity-90 disabled:opacity-50";
const quiet = "text-xs font-semibold text-muted hover:text-ink disabled:opacity-50";

const UNREAD = "Couldn't read your checked transfer numbers just now.";
const CALLING = "We're calling that number with a code: keep it to type in.";

// Ready-made cases, in words the agent can follow.
const QUICK_PICKS = [
  { label: "Asks for a person", when: "The caller asks to talk to a person, the manager or someone from the team." },
  { label: "Wants to book today", when: "The caller wants to book or buy today and asks to talk to someone about it." },
  { label: "Upset or a complaint", when: "The caller is upset or has a complaint." },
];

/** Why a business action's switch can't be used yet, with where to set it up; null when it can. */
function NotReady({ state, setup, href, unavailable }: { state: IntegrationState; setup: string; href: string; unavailable: string }) {
  if (state === "ready") return null;
  return (
    <p className="pb-3 text-xs text-muted">
      {state === "setup" ? (
        <>
          {setup}{" "}
          <Link href={href} className="font-semibold text-ink underline underline-offset-2">
            Set it up
          </Link>
        </>
      ) : state === "unread" ? (
        "Couldn't check your setup just now. Reload the page to try again."
      ) : (
        unavailable
      )}
    </p>
  );
}

async function call(url: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: { error: "Could not reach the server. Try again." } };
  }
}

/**
 * What the agent can do on a call besides talk: hang up, transfer to the team, wait, press menu
 * keys, and handle voicemail; and what it does through the business's WhatsApp and calendar.
 * Transfer numbers belong to the business and ring only once checked with a code call; checking
 * one changes what the agent runs, so the editor offers to apply it.
 */
export function ActionsTab({
  employeeId,
  config,
  issues,
  transfersLive,
  integrations,
  onChange,
  onNumbers,
}: {
  employeeId: string;
  config: AgentConfig;
  issues: CompileIssue[];
  // Whether the platform has switched call transfer on, as the editor compiles with it.
  transfersLive: boolean;
  // Whether the business's WhatsApp and calendar are set up for the business actions.
  integrations: StudioAgentView["integrations"];
  // A function builds on the editor's draft as it is when the change lands.
  onChange: (change: AgentConfig | ((current: AgentConfig) => AgentConfig)) => void;
  // The business's checked numbers whenever they're read, for the editor's compile; null when they couldn't be.
  onNumbers: (verified: string[] | null) => void;
}) {
  const { actions } = config;
  const set = (changes: Partial<Actions>) => onChange({ ...config, actions: { ...actions, ...changes } });
  const setRules = (rules: TransferRule[]) => set({ transfer: { ...actions.transfer, rules } });
  const off = !actions.enabled;
  const about = (field: string) => issues.filter((i) => i.field === field);

  const [numbers, setNumbers] = useState<Numbers | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  // A number checked on another page changes what this agent runs, so the editor hears of it here too.
  const heard = useEffectEvent((verified: unknown) => onNumbers(Array.isArray(verified) ? (verified as string[]) : null));
  useEffect(() => {
    call(`/api/studio/agents/${employeeId}/transfer-numbers`, "GET").then(({ ok, data }) => {
      if (ok && data?.ready === true && Array.isArray(data.numbers)) {
        setNumbers(data as unknown as Numbers);
        setLoadError("");
        heard(data.verifiedNumbers);
      } else {
        setLoadError(ok ? UNREAD : String(data?.error ?? "Couldn't load your transfer numbers."));
        if (ok) heard(null);
      }
    });
  }, [employeeId, reload]);

  // The list a change sends back; when it couldn't be read, the tab says what did happen and asks to load it again.
  function took(data: Record<string, unknown> | null, done: string) {
    if (!data || !Array.isArray(data.numbers)) return;
    if (data.ready !== true) {
      setNumbers(null);
      setLoadError(`${done} ${UNREAD} Try again to see them.`);
      onNumbers(null);
      return;
    }
    setNumbers((n) => ({ ...(n ?? { testPhone: null }), numbers: data.numbers as NumberItem[], ready: true }));
    onNumbers(Array.isArray(data.verifiedNumbers) ? (data.verifiedNumbers as string[]) : null);
  }

  async function act(key: string, method: "POST" | "PUT" | "DELETE", body: unknown, done: string) {
    setBusy(key);
    setError("");
    const { ok, data } = await call(`/api/studio/agents/${employeeId}/transfer-numbers`, method, body);
    setBusy(null);
    if (!ok) {
      setError(String(data?.error ?? "That didn't work. Try again."));
      return false;
    }
    took(data, done);
    return true;
  }

  async function useTestPhone() {
    if (!numbers?.testPhone) return;
    const phone = numbers.testPhone.phone;
    if (await act("test", "POST", { useTestPhone: true, phone }, `${numbers.testPhone.masked} is added as checked.`)) {
      // Built on the draft as it is when the reply comes, so edits made meanwhile stay.
      onChange((current) => {
        const { rules } = current.actions.transfer;
        if (rules.some((r) => transferNumber(r.number) === phone) || rules.length >= LIMITS.transferRules) return current;
        return { ...current, actions: { ...current.actions, transfer: { ...current.actions.transfer, rules: [...rules, { number: phone, when: "" }] } } };
      });
    }
  }

  const state = (number: string | null) => (number ? numbers?.numbers.find((n) => n.phone === number) : undefined);
  const live = transfersLive;
  const testPhone = numbers?.testPhone ?? null;
  // The test phone already answered a code call, so it saves another: as a new transfer, or for one that names it unchecked.
  const testPhoneNamed = testPhone !== null && actions.transfer.rules.some((r) => transferNumber(r.number) === testPhone.phone);
  const offerTestPhone =
    testPhone !== null && (testPhoneNamed ? !state(testPhone.phone)?.verified : actions.transfer.rules.length < LIMITS.transferRules);

  return (
    <div className="space-y-8">
      <Section title="During the call" hint="What the agent can do besides talk.">
        <div className="divide-y divide-border">
          <Row label="The agent can act during calls" hint="Hang up, transfer and the rest below. Off, it only talks, and your choices below are kept for when you turn it back on.">
            <Toggle checked={actions.enabled} onChange={(enabled) => set({ enabled })} label="The agent can act during calls" />
          </Row>
          <Row label="Hang up" hint="Lets the agent end the call itself when the conversation is over.">
            <Toggle checked={actions.endCall} disabled={off} onChange={(endCall) => set({ endCall })} label="Agent can hang up" />
          </Row>
          <Row label="Wait when asked" hint="When the caller asks for a moment, the agent says it'll wait and stays quiet. Works best with the check-in after silence on, under Call rules.">
            <Toggle checked={actions.wait} disabled={off} onChange={(wait) => set({ wait })} label="Wait when asked" />
          </Row>
          <Row label="Press menu keys" hint="If an automated phone menu answers, the agent can press keys to reach a person.">
            <Toggle checked={actions.keypad} disabled={off} onChange={(keypad) => set({ keypad })} label="Press menu keys" />
          </Row>
        </div>
        <FieldIssues issues={[...about("actions"), ...about("actions.endCall"), ...about("actions.wait"), ...about("actions.keypad")]} />
      </Section>

      <Section title="Transfer to your team" hint="Put the caller through to a person when the conversation calls for it.">
        {live && !numbers ? (
          loadError ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
              {loadError}
              <button type="button" onClick={() => setReload((r) => r + 1)} className={quiet}>
                Try again
              </button>
            </p>
          ) : (
            <p className="text-sm text-muted">Loading…</p>
          )
        ) : null}
        {!live ? (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            Call transfer comes soon: we&apos;re trying it on real calls first.
            {actions.transfer.rules.length ? " The transfer rules this agent has are kept until then." : ""}
          </p>
        ) : null}
        {numbers && live ? (
          <div className="space-y-4">
            <Row label="Transfer calls" hint="The agent tells the caller it's connecting them, then puts the call through.">
              <Toggle checked={actions.transfer.enabled} disabled={off} onChange={(enabled) => set({ transfer: { ...actions.transfer, enabled } })} label="Transfer calls" />
            </Row>

            {actions.transfer.enabled ? (
              <div className="space-y-3">
                {actions.transfer.rules.map((rule, index) => {
                  const number = transferNumber(rule.number);
                  const item = state(number);
                  const shared = number !== null && actions.transfer.rules.some((r, i) => i !== index && transferNumber(r.number) === number);
                  const update = (changes: Partial<TransferRule>) => setRules(actions.transfer.rules.map((r, i) => (i === index ? { ...r, ...changes } : r)));
                  return (
                    <div key={index} className="space-y-2 rounded-xl border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-ink">Transfer {index + 1}</p>
                        <SmallButton label={`Remove transfer ${index + 1}`} onClick={() => setRules(actions.transfer.rules.filter((_, i) => i !== index))}>
                          Remove
                        </SmallButton>
                      </div>
                      <label className="block text-xs text-muted">
                        Number
                        <input
                          inputMode="tel"
                          value={rule.number}
                          maxLength={LIMITS.transferNumber}
                          placeholder="98765 43210 or 040 2345 6789"
                          onChange={(e) => update({ number: e.target.value })}
                          className={`${input} mt-1`}
                        />
                      </label>
                      {number ? (
                        item?.verified ? (
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">✓ {maskedPhone(number)} is checked</p>
                        ) : item?.codeSent ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              aria-label={`Code for ${maskedPhone(number)}`}
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              value={codes[number] ?? ""}
                              maxLength={6}
                              placeholder="123456"
                              onChange={(e) => setCodes({ ...codes, [number]: e.target.value.replace(/\D/g, "") })}
                              className={`${input} w-32 text-center tracking-[0.3em]`}
                            />
                            <button
                              type="button"
                              disabled={busy !== null || (codes[number] ?? "").length !== 6}
                              onClick={() => act(`check:${number}`, "PUT", { phone: number, code: codes[number] }, `${maskedPhone(number)} is checked.`)}
                              className={primary}
                            >
                              {busy === `check:${number}` ? "Checking…" : "Check code"}
                            </button>
                            <button type="button" disabled={busy !== null} onClick={() => act(`send:${number}`, "POST", { phone: number }, CALLING)} className={quiet}>
                              Call again
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-amber-900 dark:text-amber-300">Not checked yet, so it won&apos;t ring.</span>
                            <button type="button" disabled={busy !== null} onClick={() => act(`send:${number}`, "POST", { phone: number }, CALLING)} className={primary}>
                              {busy === `send:${number}` ? "Calling…" : "Check this number"}
                            </button>
                          </div>
                        )
                      ) : rule.number ? (
                        <p className="text-xs text-amber-900 dark:text-amber-300">Enter an Indian number with its area code.</p>
                      ) : null}
                      {shared ? <p className="text-xs text-muted">Another transfer uses this number too: both cases go to it.</p> : null}
                      <label className="block text-xs text-muted">
                        Transfer the call when…
                        <input
                          value={rule.when}
                          maxLength={LIMITS.transferWhen}
                          placeholder="the caller wants to talk to a person (or: manager tho matladali ante)"
                          onChange={(e) => update({ when: e.target.value })}
                          className={`${input} mt-1`}
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_PICKS.map((pick) => (
                          <SmallButton key={pick.label} onClick={() => update({ when: pick.when })}>
                            {pick.label}
                          </SmallButton>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-3">
                  {actions.transfer.rules.length < LIMITS.transferRules ? (
                    <SmallButton onClick={() => setRules([...actions.transfer.rules, { number: "", when: "" }])}>Add a transfer</SmallButton>
                  ) : null}
                  {offerTestPhone ? (
                    <button type="button" disabled={busy !== null} onClick={useTestPhone} className={quiet}>
                      {busy === "test" ? "Adding…" : testPhoneNamed ? `Use my checked number for ${testPhone.masked}` : `Use my checked number, ${testPhone.masked}`}
                    </button>
                  ) : null}
                </div>
                {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
                <FieldIssues issues={about("actions.transfer")} />
                <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
                  <li>To check a number, we ring it once and read out a 6-digit code in English. Ask whoever answers for it.</li>
                  <li>Transferred calls come from the platform&apos;s number, so save it on that phone and your team will pick up.</li>
                  <li>If nobody answers, the call rings out and can&apos;t come back to the agent. Use a number someone answers during calling hours.</li>
                  <li>Calls to your phone don&apos;t transfer. Chatting with it shows when the agent would.</li>
                </ul>
                {numbers.numbers.length ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs font-semibold text-muted">Your business&apos;s transfer numbers</summary>
                    <ul className="mt-2 space-y-1">
                      {numbers.numbers.map((n) => (
                        <li key={n.phone} className="flex items-center justify-between gap-2 rounded-lg bg-background px-3 py-1.5 text-xs">
                          <span className="text-ink">
                            {maskedPhone(n.phone)} · {n.verified ? "checked" : "not checked"}
                          </span>
                          <button type="button" disabled={busy !== null} onClick={() => act(`remove:${n.phone}`, "DELETE", { phone: n.phone }, `${maskedPhone(n.phone)} is removed.`)} className={quiet}>
                            {busy === `remove:${n.phone}` ? "Removing…" : "Remove"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {!live ? <FieldIssues issues={about("actions.transfer")} /> : null}
      </Section>

      <Section title="WhatsApp and calendar" hint="What the agent does through your business's own setup, on the Integrations page.">
        <div className="divide-y divide-border">
          <div>
            <Row
              label="Send WhatsApp during the call"
              hint="When the conversation calls for it, the agent sends your WhatsApp message while it's still talking. Off, the messages you send after calls still go."
            >
              <Toggle
                checked={actions.whatsappDuringCall}
                disabled={off || integrations.whatsappDuringCall !== "ready"}
                onChange={(whatsappDuringCall) => set({ whatsappDuringCall })}
                label="Send WhatsApp during the call"
              />
            </Row>
            <NotReady
              state={integrations.whatsappDuringCall}
              setup="Your WhatsApp isn't set to send during calls."
              href="/dashboard/integrations/whatsapp"
              unavailable="Sending WhatsApp during calls isn't available yet."
            />
          </div>
          <div>
            <Row
              label="Add agreed visits to your calendar"
              hint="When the customer agrees a time to visit, the agent says it back to them, and it goes into your Google Calendar after the call. This works even with actions off."
            >
              <Toggle
                checked={actions.calendarVisits}
                disabled={integrations.calendar !== "ready"}
                onChange={(calendarVisits) => set({ calendarVisits })}
                label="Add agreed visits to your calendar"
              />
            </Row>
            <NotReady
              state={integrations.calendar}
              setup="Connect your Google Calendar first."
              href="/dashboard/integrations"
              unavailable="Google Calendar isn't available yet."
            />
          </div>
        </div>
        <p className="text-xs text-muted">Like the rest of this tab, a change here reaches calls when you go live.</p>
      </Section>

      <Section title="Voicemail" hint="Most Indian mobiles have no voicemail. Leave this off unless the people you call do.">
        <div className="divide-y divide-border">
          <Row label="Hang up on voicemail" hint="When voicemail answers, the agent ends the call, leaving the message below first if there is one.">
            <Toggle checked={actions.voicemail.enabled} disabled={off} onChange={(enabled) => set({ voicemail: { ...actions.voicemail, enabled } })} label="Hang up on voicemail" />
          </Row>
        </div>
        {actions.voicemail.enabled ? (
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">Message to leave</p>
            <TextArea
              label="Voicemail message"
              value={actions.voicemail.message}
              max={LIMITS.voicemailMessage}
              rows={3}
              placeholder="Hello, this is Priya from Sunrise Homes about your enquiry. We'll call you again soon."
              onChange={(message) => set({ voicemail: { ...actions.voicemail, message } })}
            />
            <p className="text-xs text-muted">The same message is left on every call, so leave out names. Each retry that reaches voicemail leaves it again.</p>
          </div>
        ) : null}
        <FieldIssues issues={about("actions.voicemail")} />
      </Section>
    </div>
  );
}
