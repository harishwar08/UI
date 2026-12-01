"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { DraftReview } from "@/components/studio/DraftReview";
import { SpeakButton } from "@/components/studio/SpeakButton";
import { input } from "@/components/studio/fields";
import { AI_LIMITS, LIMITS, STUDIO_LANGUAGES, switchLanguages, type AgentConfig, type StudioLanguage } from "@/lib/studio/agent-config";
import { AGENT_PURPOSES, TEMPLATES, findTemplate, templateDraft, type TemplateKey, type WizardChoice } from "@/lib/studio/templates";

const STEPS = ["What it does", "Describe it", "Review"] as const;

const EXAMPLES: Record<WizardChoice["purpose"], string> = {
  new_leads:
    "We sell 2 and 3 BHK flats in Gachibowli, Hyderabad. Call people who fill our Facebook form, find out their budget and when they want to buy, and book a site visit.",
  call_list: "Call our customers from last year, remind them their AC is due for a service, and book a visit if they want one.",
  inbound: "Answer calls to our dental clinic. Tell people our timings, book appointments, and send emergencies to the nearest hospital.",
};

const primary = "rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-50";
const secondary = "rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground transition hover:border-accent disabled:opacity-50";

function Choice({ checked, onSelect, title, hint, tag }: { checked: boolean; onSelect: () => void; title: string; hint?: string; tag?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`rounded-xl border px-4 py-3 text-left transition ${checked ? "border-accent bg-background" : "border-border hover:border-accent"}`}
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-ink">
        {title}
        {tag ? <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted">{tag}</span> : null}
      </span>
      {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
    </button>
  );
}

/**
 * The creation wizard: what the agent does and in which language, a description (typed or spoken)
 * that AI turns into a draft or a template as it is, then a review. Creating saves a draft agent;
 * nothing reaches calls until it is published from the editor.
 */
export function AgentWizard({ business, suggested }: { business: { name: string; industry: string | null }; suggested: TemplateKey | null }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState<WizardChoice>({ name: "", purpose: "new_leads", language: "te", extra: [] });
  const [template, setTemplate] = useState<TemplateKey | null>(suggested);
  const [description, setDescription] = useState("");
  const [dictation, setDictation] = useState<StudioLanguage>("te");
  const [draft, setDraft] = useState<AgentConfig | null>(null);
  const [busy, setBusy] = useState<"draft" | "create" | null>(null);
  const [error, setError] = useState("");

  const others = switchLanguages(choice.language);
  const switchable = others.length > 0;
  const label = (code: StudioLanguage) => STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;

  function setLanguage(language: StudioLanguage) {
    setChoice({ ...choice, language, extra: [] });
    setDictation(language);
  }

  async function draftWithAi() {
    setBusy("draft");
    setError("");
    try {
      const res = await fetch("/api/studio/ai/draft-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...choice, description, template }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.draft) {
        setError(data?.error ?? "Couldn't draft the agent. Try again, or start from a template.");
        return;
      }
      setDraft(data.draft);
      setStep(2);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function startFromTemplate() {
    setError("");
    setDraft(templateDraft(findTemplate(template), choice));
    setStep(2);
  }

  async function create() {
    if (!draft) return;
    setBusy("create");
    setError("");
    try {
      const res = await fetch("/api/studio/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: choice.name, draft }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.id) {
        setError(data?.error ?? "Could not create the agent.");
        setBusy(null);
        return;
      }
      router.push(`/dashboard/studio/agents/${data.id}?tab=script`);
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={i === step ? "font-semibold text-ink" : "text-muted"}>
            {i + 1}. {name}
          </li>
        ))}
      </ol>

      <div className="space-y-6 rounded-2xl border border-border bg-surface p-5 sm:p-6">
        {step === 0 ? (
          <>
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-ink">Your agent&apos;s name</span>
              <input
                autoFocus
                value={choice.name}
                maxLength={LIMITS.name}
                placeholder="Priya"
                onChange={(e) => setChoice({ ...choice, name: e.target.value })}
                className={input}
              />
              <span className="block text-xs text-muted">Callers hear this name.</span>
            </label>

            <div className="space-y-2" role="radiogroup" aria-label="What the agent does">
              <p className="text-sm font-semibold text-ink">What will it do?</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {AGENT_PURPOSES.map((p) => (
                  <Choice key={p.key} checked={choice.purpose === p.key} onSelect={() => setChoice({ ...choice, purpose: p.key })} title={p.label} hint={p.hint} />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block space-y-2">
                <span className="text-sm font-semibold text-ink">Language it speaks</span>
                <select value={choice.language} onChange={(e) => setLanguage(e.target.value as StudioLanguage)} className={`${input} sm:w-60`}>
                  {STUDIO_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              {switchable ? (
                others.map((code) => (
                  <label key={code} className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={choice.extra.includes(code)}
                      onChange={(e) => setChoice({ ...choice, extra: e.target.checked ? [...choice.extra, code] : choice.extra.filter((l) => l !== code) })}
                    />
                    Switches to {label(code)} when the caller does
                  </label>
                ))
              ) : (
                <p className="text-xs text-muted">It speaks {label(choice.language)}, with the everyday English words people mix in.</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <Link href="/dashboard/studio/agents" className="text-sm text-muted hover:text-foreground">
                Cancel
              </Link>
              <button type="button" className={primary} disabled={!choice.name.trim()} onClick={() => setStep(1)}>
                Continue
              </button>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <div className="space-y-2" role="radiogroup" aria-label="Template">
              <p className="text-sm font-semibold text-ink">Start from</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {TEMPLATES.map((t) => (
                  <Choice key={t.key} checked={template === t.key} onSelect={() => setTemplate(t.key)} title={t.label} tag={t.key === suggested ? "Suggested" : undefined} />
                ))}
                <Choice checked={template === null} onSelect={() => setTemplate(null)} title="Nothing" hint="A blank script" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label htmlFor="agent-description" className="text-sm font-semibold text-ink">
                  Describe what {choice.name.trim() || "the agent"} should do
                </label>
                <span className="flex items-center gap-2 text-xs text-muted">
                  <select
                    aria-label="Language you'll speak in"
                    value={dictation}
                    onChange={(e) => setDictation(e.target.value as StudioLanguage)}
                    className="rounded-md border border-border bg-background px-1.5 py-1 text-xs"
                  >
                    {STUDIO_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <SpeakButton language={dictation} onText={(text) => setDescription((d) => `${d}${d && !d.endsWith(" ") ? " " : ""}${text}`.slice(0, AI_LIMITS.description))} />
                </span>
              </div>
              <textarea
                id="agent-description"
                value={description}
                rows={6}
                maxLength={AI_LIMITS.description}
                placeholder={EXAMPLES[choice.purpose]}
                onChange={(e) => setDescription(e.target.value)}
                className={`${input} resize-y`}
              />
              <p className="text-xs text-muted">
                What you sell, who it calls and what a good call ends with. Add facts callers ask about, like prices or timings, and the agent can use them.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="text-sm text-muted hover:text-foreground" onClick={() => setStep(0)}>
                Back
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={secondary} disabled={busy !== null} onClick={startFromTemplate}>
                  {template ? "Use the template as it is" : "Start with a blank script"}
                </button>
                <button type="button" className={primary} disabled={busy !== null || !description.trim()} onClick={draftWithAi}>
                  {busy === "draft" ? "Drafting…" : "Draft with AI"}
                </button>
              </div>
            </div>
          </>
        ) : null}

        {step === 2 && draft ? (
          <>
            <DraftReview config={draft} business={business} />
            <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted">
              You can change all of this in the editor. Nothing reaches your calls until you go live.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="text-sm text-muted hover:text-foreground" onClick={() => setStep(1)}>
                Back
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {description.trim() ? (
                  <button type="button" className={secondary} disabled={busy !== null} onClick={draftWithAi}>
                    {busy === "draft" ? "Drafting…" : "Draft again"}
                  </button>
                ) : null}
                <button type="button" className={primary} disabled={busy !== null} onClick={create}>
                  {busy === "create" ? "Creating…" : "Create agent"}
                </button>
              </div>
            </div>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
