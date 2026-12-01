"use client";

import { useId, useState } from "react";

import type { WhatsAppProviderId } from "@/lib/database.types";
import {
  CAMPAIGN_VARIABLE_SOURCES,
  campaignProblem,
  MAX_CAMPAIGN_NAME,
  MAX_CAMPAIGN_VARIABLES,
  MAX_CUSTOM_TEXT,
  MAX_DURING_CALL_WHEN,
  MAX_LANGUAGE,
  sanitizeCampaign,
  type WhatsAppCampaign,
  type CampaignVariable,
  type CampaignVariableSource,
} from "@/lib/whatsapp/settings";

/** What the AiSensy and Meta setup forms need from the server. */
export type CampaignSetupData = {
  /**
   * The number that sends this business's own template, when one does: which way it sends, when its
   * key or token was saved (ready to show), and for Meta its Phone number ID and number.
   */
  saved: { provider: WhatsAppProviderId; on: string; phoneNumberId: string | null; displayPhone: string | null } | null;
  campaign: WhatsAppCampaign | null;
  /** The platform has the send_whatsapp tool, so agents can send during calls. */
  duringCallAvailable: boolean;
  /** The business's photos and documents that are on, for the template's header. */
  files: { image: number; document: number };
  /** For the test's sample values. */
  businessName: string;
  agentName: string;
};

const SOURCE_LABEL: Record<CampaignVariableSource, string> = {
  customer_name: "Customer's name",
  business_name: "Business name",
  agent_name: "AI employee's name",
  customer_phone: "Customer's phone number",
  asked_for: "What they asked for",
  custom: "Fixed text",
};

const HEADER_LABEL: Record<WhatsAppProviderId, Record<WhatsAppCampaign["header"], string>> = {
  aisensy: {
    none: "No file (text only, or the campaign's own file)",
    image: "Photo: the one the caller asked for",
    document: "Document: the brochure or price list the caller asked for",
  },
  meta: {
    none: "No file (a text header, or none)",
    image: "Photo: the one the caller asked for",
    document: "Document: the brochure or price list the caller asked for",
  },
};

const NEW_CAMPAIGN: WhatsAppCampaign = {
  campaignName: "",
  language: "en",
  variables: [],
  header: "none",
  duringCall: false,
  duringCallWhen: "",
  afterCall: true,
  afterCallTo: "asked",
};

/** The words that differ between the two ways to send. */
const COPY = {
  aisensy: {
    guide: "How do I get these details from AiSensy?",
    docs: { href: "https://wiki.aisensy.com/en/articles/11501889-api-reference-docs", label: "AiSensy's API reference docs →" },
    note: "No webhook or Custom App needed. The campaign name below tells AiSensy which template to send; add your API key and you're set.",
    secret: "AiSensy API key",
    secretPlaceholder: "AiSensy API key",
    useSaved: "Use the saved key",
    missingSecret: "Paste your AiSensy API key.",
    saved: "Saved. Your AI employee sends this from your next call.",
    tested: "AiSensy took the message. It should reach your WhatsApp in a few seconds.",
    testIntro:
      "Sends the campaign as it is on the Setup tab, even before you save, to your own WhatsApp with sample values. If it arrives, the API key, the campaign name and the variables are all right.",
    noName: "Campaign name not set",
  },
  meta: {
    guide: "How to set this up in Meta Cloud API",
    docs: { href: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started", label: "Meta's official setup docs →" },
    note: "No webhook needed: your Phone number ID, a permanent token and your template's name are all it takes. Meta bills your own account for each message, and customers' replies go to your Meta app, not to this dashboard.",
    secret: "Meta access token",
    secretPlaceholder: "Permanent access token (starts with EAA…)",
    useSaved: "Use the saved token",
    missingSecret: "Paste your permanent access token.",
    saved: "Saved. Your AI employee sends this template from your next call.",
    tested: "Meta took the message. It should reach your WhatsApp in a few seconds.",
    testIntro:
      "Sends the template as it is on the Setup tab, even before you save, to your own WhatsApp with sample values. If it arrives, the Phone number ID, the token, the template's name and language, and the variables are all right.",
    noName: "Template name not set",
  },
} satisfies Record<WhatsAppProviderId, Record<string, unknown>>;

const link = "font-semibold text-accent hover:underline";

const GUIDE: Record<WhatsAppProviderId, { title: string; body: React.ReactNode }[]> = {
  aisensy: [
    {
      title: "Create an AiSensy account",
      body: (
        <>
          Sign up at{" "}
          <a href="https://www.aisensy.com/" target="_blank" rel="noreferrer" className={link}>
            aisensy.com
          </a>{" "}
          and connect your WhatsApp Business number through their setup flow.
        </>
      ),
    },
    {
      title: "Create a template",
      body: (
        <>
          Go to <strong className="text-ink">Manage → Message Templates → Create Template</strong>. Use {"{{1}}"}, {"{{2}}"}… in the body for
          the parts that change per caller, and submit it for approval. To send a photo or brochure with it, give it an image or document
          header.
        </>
      ),
    },
    {
      title: "Wrap it in an API campaign",
      body: (
        <>
          Once it&apos;s approved, go to <strong className="text-ink">Campaigns → Launch campaign</strong>, choose{" "}
          <strong className="text-ink">API campaign</strong>, pick your template and set it Live. The campaign&apos;s exact name goes in Campaign
          name below, not the template&apos;s own name.
        </>
      ),
    },
    {
      title: "Copy your API key",
      body: (
        <>
          In AiSensy, go to <strong className="text-ink">Manage → API Key</strong> and copy it.
        </>
      ),
    },
  ],
  meta: [
    {
      title: "Create a Meta Business account and app",
      body: (
        <>
          At{" "}
          <a href="https://business.facebook.com/" target="_blank" rel="noreferrer" className={link}>
            business.facebook.com
          </a>
          , set one up if you don&apos;t have one. Then at{" "}
          <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className={link}>
            developers.facebook.com/apps
          </a>{" "}
          go to <strong className="text-ink">Create App → Business</strong> and add the <strong className="text-ink">WhatsApp</strong> product.
          Meta gives you a free test number straight away, good enough to try this before adding your real business number.
        </>
      ),
    },
    {
      title: "Copy your Phone number ID",
      body: (
        <>
          In your app, go to <strong className="text-ink">WhatsApp → API Setup</strong> and copy the <strong className="text-ink">Phone number ID</strong>{" "}
          shown there. It is a long string of digits, not the phone number itself.
        </>
      ),
    },
    {
      title: "Create and submit a template",
      body: (
        <>
          In <strong className="text-ink">WhatsApp Manager → Message templates → Create template</strong>, add a header if you want one (an image or
          document header carries your photo or brochure), then the body text with {"{{1}}"}, {"{{2}}"}… for the parts that change per caller.
          Submit it; Meta usually approves in minutes to a few hours. Note its exact name and language once approved.
        </>
      ),
    },
    {
      title: "Make a permanent access token",
      body: (
        <>
          In <strong className="text-ink">Business settings → Users → System users</strong>, add one, and under{" "}
          <strong className="text-ink">Assign assets</strong> give it your app and your WhatsApp account. Then{" "}
          <strong className="text-ink">Generate token</strong> with the <span className="font-mono text-xs">whatsapp_business_messaging</span> and{" "}
          <span className="font-mono text-xs">whatsapp_business_management</span> permissions, and expiry set to Never.
        </>
      ),
    },
  ],
};

const field =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-ink outline-hidden transition placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/15";
const label = "text-sm font-semibold text-muted";
const primary = "rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50";
const secondary =
  "rounded-xl border border-border bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-accent disabled:opacity-50";

/** The values a test fills the template with; the server's sendCampaignTest uses the same. */
function sampleValue(variable: CampaignVariable, data: CampaignSetupData, phone: string): string {
  switch (variable.source) {
    case "customer_name":
      return "Ravi";
    case "business_name":
      return data.businessName || "Your business";
    case "agent_name":
      return data.agentName || data.businessName || "Your AI employee";
    case "customer_phone":
      return phone.trim() || "+919876543210";
    case "asked_for":
      return "photos";
    case "custom":
      return variable.text || "…";
  }
}

/**
 * The template the form opens with. One set up for the other way to send keeps its values and
 * timing, but not its name: an AiSensy campaign's name means nothing to Meta, and the other way round.
 */
function initialCampaign(provider: WhatsAppProviderId, data: CampaignSetupData): WhatsAppCampaign {
  if (!data.campaign) return NEW_CAMPAIGN;
  if (data.saved && data.saved.provider !== provider) return { ...data.campaign, campaignName: "", language: "en" };
  return data.campaign;
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  name,
}: {
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  name: string;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
            value === option.value ? "border-ink bg-surface text-ink shadow-sm" : "border-transparent bg-accent-soft text-accent hover:border-accent/40"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, required, children }: { title: string; required?: boolean; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border pt-6">
      <h3 className={label}>
        {title}
        {required ? <span className="text-danger"> *</span> : null}
      </h3>
      {children}
    </section>
  );
}

/** A choice of when to send, as a card with a tick. */
function TimingCard({
  checked,
  disabled,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  description: string;
}) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/30 ${
        checked ? "border-accent bg-accent-soft" : "border-border bg-background hover:border-accent/50"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
      <span>
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{description}</span>
      </span>
    </label>
  );
}

type Props = {
  /** AiSensy: its API key and the API campaign to send. Meta: the Phone number ID, a token and the template. */
  provider: WhatsAppProviderId;
  businessId: string;
  data: CampaignSetupData;
  /** In a dialog: the form scrolls between fixed tabs and a fixed footer, and Cancel closes it. */
  inDialog?: boolean;
  onCancel?: () => void;
  onSaved?: () => void;
};

/**
 * Sending the business's own approved WhatsApp template: through AiSensy, with the project's API key
 * and the API campaign that wraps the template, or straight through Meta's Cloud API, with the
 * number's Phone number ID, a permanent token and the template's name and language. Then its values
 * in order, and when it goes (during the call, after it, or both). A second tab sends it as it
 * stands to the owner's own number, which is the only full check either service offers.
 */
export function CampaignSetup({ provider, businessId, data, inDialog = false, onCancel, onSaved }: Props) {
  const ids = useId();
  const copy = COPY[provider];
  const meta = provider === "meta";
  const savedHere = data.saved?.provider === provider ? data.saved : null;
  const [tab, setTab] = useState<"setup" | "test">("setup");
  const [draft, setDraft] = useState<WhatsAppCampaign>(() => initialCampaign(provider, data));
  const [keyMode, setKeyMode] = useState<"saved" | "new">(savedHere ? "saved" : "new");
  const [secret, setSecret] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState(savedHere?.phoneNumberId ?? "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const update = (change: Partial<WhatsAppCampaign>) => setDraft((current) => ({ ...current, ...change }));
  const setVariable = (index: number, change: Partial<CampaignVariable>) =>
    update({ variables: draft.variables.map((v, i) => (i === index ? { ...v, ...change } : v)) });
  const key = keyMode === "new" ? secret.trim() : "";
  const numberId = phoneNumberId.replace(/\s/g, "");
  const missingFiles = draft.header !== "none" && data.files[draft.header] === 0;

  function problem(): string | null {
    if (meta && !numberId) return "Paste your Phone number ID from WhatsApp → API Setup.";
    if (keyMode === "new" && !key) return copy.missingSecret;
    return campaignProblem(sanitizeCampaign(draft), data.duringCallAvailable, provider);
  }

  async function post(path: string, body: Record<string, unknown>) {
    const secrets = meta ? { phoneNumberId: numberId, accessToken: key } : { apiKey: key };
    const res = await fetch(`/api/integrations/whatsapp/${provider}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId, ...secrets, campaign: draft, ...body }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    return {
      ok: Boolean(res?.ok),
      error: typeof json.error === "string" ? json.error : null,
      displayPhone: typeof json.displayPhone === "string" ? json.displayPhone : null,
    };
  }

  async function save() {
    const wrong = problem();
    if (wrong) {
      setTab("setup");
      setMessage({ tone: "bad", text: wrong });
      return;
    }
    setBusy("save");
    setMessage(null);
    const result = await post("", {});
    setBusy(null);
    if (!result.ok) {
      setMessage({ tone: "bad", text: result.error ?? "Could not save. Please try again." });
      return;
    }
    if (key) {
      setKeyMode("saved");
      setSecret("");
    }
    setMessage({ tone: "good", text: result.displayPhone ? `Connected ${result.displayPhone}. ${copy.saved}` : copy.saved });
    onSaved?.();
  }

  async function sendTest() {
    if (meta && !numberId) {
      setMessage({ tone: "bad", text: "Paste your Phone number ID on the Setup tab first." });
      return;
    }
    if (keyMode === "new" && !key) {
      setMessage({ tone: "bad", text: `${copy.missingSecret.replace(/\.$/, "")} on the Setup tab first.` });
      return;
    }
    setBusy("test");
    setMessage(null);
    const result = await post("/test", { phone });
    setBusy(null);
    setMessage(result.ok ? { tone: "good", text: copy.tested } : { tone: "bad", text: result.error ?? "The test didn't send. Please try again." });
  }

  const tabs = (
    <div role="tablist" aria-label={meta ? "Meta Cloud API setup" : "AiSensy setup"} className="grid grid-cols-2 gap-1 rounded-2xl bg-background p-1">
      {(["setup", "test"] as const).map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          id={`${ids}-${t}-tab`}
          aria-selected={tab === t}
          aria-controls={`${ids}-${t}`}
          onClick={() => setTab(t)}
          className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === t ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {t === "setup" ? "Setup" : "Send a test"}
        </button>
      ))}
    </div>
  );

  const secretField =
    keyMode === "saved" ? (
      <p className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-ink">
        {copy.secret} <span className="text-muted">· saved {savedHere?.on}</span>
      </p>
    ) : (
      <label className="block">
        <span className="sr-only">{copy.secret}</span>
        <input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          maxLength={meta ? 1000 : 500}
          autoComplete="off"
          spellCheck={false}
          placeholder={copy.secretPlaceholder}
          className={field}
        />
      </label>
    );

  const setup = (
    <div role="tabpanel" id={`${ids}-setup`} aria-labelledby={`${ids}-setup-tab`} className="space-y-6">
      <details open={!savedHere} className="group rounded-2xl border border-border bg-background">
        <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <span className="flex items-center justify-between gap-3">
            {copy.guide}
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="m5 8 5 5 5-5" />
            </svg>
          </span>
        </summary>
        <ol className="space-y-4 px-5 pb-5">
          {GUIDE[provider].map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">{i + 1}</span>
              <span className="min-w-0 text-sm text-muted">
                <span className="block font-semibold text-ink">{step.title}</span>
                {step.body}
              </span>
            </li>
          ))}
          <li>
            <a href={copy.docs.href} target="_blank" rel="noreferrer" className={`text-sm ${link}`}>
              {copy.docs.label}
            </a>
          </li>
        </ol>
      </details>

      <p className="rounded-2xl bg-accent-soft px-5 py-3.5 text-sm text-ink">{copy.note}</p>

      {meta ? (
        <Section title="Phone number ID" required>
          <label className="block">
            <span className="sr-only">Phone number ID</span>
            <input
              type="text"
              inputMode="numeric"
              value={phoneNumberId}
              onChange={(e) => setPhoneNumberId(e.target.value)}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. 106540352242922"
              className={field}
            />
          </label>
          <p className="text-sm text-muted">
            From WhatsApp → API Setup in your Meta app.
            {savedHere?.displayPhone ? ` Saved for ${savedHere.displayPhone}.` : ""}
          </p>
        </Section>
      ) : null}

      <Section title={meta ? "Access token" : "Authentication"} required>
        {savedHere ? (
          <Segmented
            name={copy.secret}
            value={keyMode}
            onChange={setKeyMode}
            options={[
              { value: "saved", label: copy.useSaved },
              { value: "new", label: "Save a new one" },
            ]}
          />
        ) : null}
        {secretField}
        <p className="text-sm text-muted">
          Saved once and used by every AI employee of your business. It&apos;s stored encrypted and never shown again; replace it here and every
          call uses the new one straight away.
        </p>
      </Section>

      <Section title="Template" required>
        {meta ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <label className="block space-y-1.5">
              <span className="block text-sm text-muted">Template name, exactly as in WhatsApp Manager</span>
              <input
                type="text"
                value={draft.campaignName}
                onChange={(e) => update({ campaignName: e.target.value })}
                maxLength={MAX_CAMPAIGN_NAME}
                autoComplete="off"
                spellCheck={false}
                placeholder="e.g. call_followup"
                className={field}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="block text-sm text-muted">Language code</span>
              <input
                type="text"
                value={draft.language}
                onChange={(e) => update({ language: e.target.value })}
                maxLength={MAX_LANGUAGE}
                autoComplete="off"
                spellCheck={false}
                placeholder="en"
                className={field}
              />
            </label>
          </div>
        ) : (
          // Shown, not screen-reader only: under "Template", owners typed the template's name and AiSensy answered "Campaign does not exist".
          <label className="block space-y-1.5">
            <span className="block text-sm text-muted">
              API campaign name: the name on the campaign&apos;s page in AiSensy, not the template&apos;s name
            </span>
            <input
              type="text"
              value={draft.campaignName}
              onChange={(e) => update({ campaignName: e.target.value })}
              maxLength={MAX_CAMPAIGN_NAME}
              autoComplete="off"
              spellCheck={false}
              placeholder="Campaign name"
              className={field}
            />
          </label>
        )}
        <label className="block">
          <span className="text-sm text-muted">File in the template&apos;s header</span>
          <select
            value={draft.header}
            onChange={(e) => update({ header: e.target.value as WhatsAppCampaign["header"] })}
            className={`${field} mt-1.5`}
          >
            {(["none", "image", "document"] as const).map((h) => (
              <option key={h} value={h}>
                {HEADER_LABEL[provider][h]}
              </option>
            ))}
          </select>
        </label>
        {missingFiles ? (
          <p className="text-sm text-danger">
            You have no {draft.header === "image" ? "photos" : "documents"} under Photos &amp; brochures yet, so nothing can be sent until you add one.
          </p>
        ) : null}
      </Section>

      <Section title="Body variables, in order">
        <p className="-mt-1 text-sm text-muted">Filled into your template&apos;s placeholders in this order.</p>
        {draft.variables.length ? (
          <ol className="space-y-2">
            {draft.variables.map((variable, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <span className="w-12 shrink-0 font-mono text-sm text-muted">{`{{${i + 1}}}`}</span>
                <label className="min-w-0 flex-1">
                  <span className="sr-only">{`Value for {{${i + 1}}}`}</span>
                  <select
                    value={variable.source}
                    onChange={(e) => setVariable(i, { source: e.target.value as CampaignVariableSource })}
                    className={field}
                  >
                    {CAMPAIGN_VARIABLE_SOURCES.map((source) => (
                      <option key={source} value={source}>
                        {SOURCE_LABEL[source]}
                      </option>
                    ))}
                  </select>
                </label>
                {variable.source === "custom" ? (
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">{`Text for {{${i + 1}}}`}</span>
                    <input
                      type="text"
                      value={variable.text}
                      onChange={(e) => setVariable(i, { text: e.target.value })}
                      maxLength={MAX_CUSTOM_TEXT}
                      placeholder="The words to send"
                      className={field}
                    />
                  </label>
                ) : null}
                <button
                  type="button"
                  onClick={() => update({ variables: draft.variables.filter((_, j) => j !== i) })}
                  aria-label={`Remove {{${i + 1}}}`}
                  className="rounded-lg p-2 text-muted transition hover:bg-danger/10 hover:text-danger"
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M5 5l10 10M15 5 5 15" />
                  </svg>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">
            None yet. Add one for each {"{{1}}"}, {"{{2}}"}… placeholder in your approved template&apos;s body, in the same order.
          </p>
        )}
        {draft.variables.length < MAX_CAMPAIGN_VARIABLES ? (
          <button
            type="button"
            onClick={() => update({ variables: [...draft.variables, { source: draft.variables.length ? "custom" : "customer_name", text: "" }] })}
            className="rounded-xl border border-dashed border-border px-4 py-2 text-sm font-semibold text-accent transition hover:border-accent"
          >
            + Add
          </button>
        ) : null}
      </Section>

      <Section title="When should this send?" required>
        <div className="grid gap-3 sm:grid-cols-2">
          <TimingCard
            checked={draft.duringCall}
            disabled={!data.duringCallAvailable && !draft.duringCall}
            onChange={(duringCall) => update({ duringCall })}
            title="During the call"
            description={
              data.duringCallAvailable
                ? "Your AI employee decides mid-call whether to send it, based on how the conversation goes."
                : "Not switched on for this platform yet."
            }
          />
          <TimingCard
            checked={draft.afterCall}
            onChange={(afterCall) => update({ afterCall })}
            title="After the call ends"
            description="Sends automatically once the call is over."
          />
        </div>
        {draft.duringCall ? (
          <label className="block">
            <span className={label}>
              When during the call?<span className="text-danger"> *</span>
            </span>
            <textarea
              value={draft.duringCallWhen}
              onChange={(e) => update({ duringCallWhen: e.target.value })}
              maxLength={MAX_DURING_CALL_WHEN}
              rows={2}
              placeholder="e.g. when the caller asks for the price list"
              className={`${field} mt-2 resize-y`}
            />
          </label>
        ) : null}
        {draft.afterCall ? (
          <div className="space-y-2">
            <p className={label}>Who gets it after the call?</p>
            <Segmented
              name="Who gets it after the call"
              value={draft.afterCallTo}
              onChange={(afterCallTo) => update({ afterCallTo })}
              options={[
                { value: "asked", label: "Callers who ask for details" },
                { value: "everyone", label: "Everyone who answers" },
              ]}
            />
            {draft.duringCall ? <p className="text-sm text-muted">A caller who got it during the call isn&apos;t sent it again.</p> : null}
          </div>
        ) : null}
      </Section>
    </div>
  );

  const test = (
    <div role="tabpanel" id={`${ids}-test`} aria-labelledby={`${ids}-test-tab`} className="space-y-6">
      <p className="text-sm text-muted">{copy.testIntro}</p>
      {meta ? (
        <p className="rounded-2xl bg-accent-soft px-5 py-3.5 text-sm text-ink">
          On Meta&apos;s free test number? Add your own number under <strong>WhatsApp → API Setup → To</strong> first; the test number only sends to
          numbers on that list.
        </p>
      ) : null}
      <label className="block">
        <span className={label}>
          Your WhatsApp number<span className="text-danger"> *</span>
        </span>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="tel"
          placeholder="+91 98765 43210"
          className={`${field} mt-2`}
        />
      </label>
      <div className="rounded-2xl border border-border bg-background p-4">
        <p className="text-sm font-semibold text-ink">
          {draft.campaignName.trim() || copy.noName}
          {meta && draft.campaignName.trim() ? <span className="font-normal text-muted"> · {draft.language.trim() || "en"}</span> : null}
        </p>
        {draft.variables.length ? (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {draft.variables.map((variable, i) => (
              <div key={i} className="contents">
                <dt className="font-mono text-muted">{`{{${i + 1}}}`}</dt>
                <dd className="min-w-0 break-words text-ink">{sampleValue(variable, data, phone)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-1 text-sm text-muted">No variables.</p>
        )}
        {draft.header !== "none" ? (
          <p className="mt-2 text-sm text-muted">With your first {draft.header === "image" ? "photo" : "document"} in the header.</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={sendTest}
        disabled={busy !== null || !phone.trim() || !draft.campaignName.trim() || (meta && !numberId)}
        className={primary}
      >
        {busy === "test" ? "Sending…" : "Send test"}
      </button>
    </div>
  );

  const status = message ? (
    <p role="status" className={`rounded-xl px-4 py-2.5 text-sm font-medium ${message.tone === "good" ? "bg-accent-soft text-accent" : "bg-danger/10 text-danger"}`}>
      {message.text}
    </p>
  ) : null;

  const footer = (
    <div className={`flex flex-wrap items-center gap-3 ${inDialog ? "justify-between border-t border-border px-6 py-4 sm:px-8" : ""}`}>
      {onCancel ? (
        <button type="button" onClick={onCancel} className={secondary}>
          Cancel
        </button>
      ) : null}
      <button type="button" onClick={save} disabled={busy !== null} className={primary}>
        {busy === "save" ? "Saving…" : "Save"}
      </button>
    </div>
  );

  if (!inDialog) {
    return (
      <div className="space-y-6">
        {tabs}
        {tab === "setup" ? setup : test}
        {status}
        {footer}
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-6 pt-5 sm:px-8">{tabs}</div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6 sm:px-8">
        {tab === "setup" ? setup : test}
        {status}
      </div>
      {footer}
    </div>
  );
}
