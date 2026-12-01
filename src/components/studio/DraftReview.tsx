"use client";

import { useMemo } from "react";

import { STUDIO_LANGUAGES, openingSummary, type AgentConfig } from "@/lib/studio/agent-config";
import { compileAgent } from "@/lib/studio/compile";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

/** A new agent's draft at a glance, with what the compiler says about it, before it is created. */
export function DraftReview({ config, business }: { config: AgentConfig; business: { name: string; industry: string | null } }) {
  const compiled = useMemo(() => compileAgent({ config, business }), [config, business]);
  const language = (code: string) => STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;
  const { script } = config;

  return (
    <div className="space-y-5 text-sm">
      <p className="text-muted">
        <span className="font-semibold text-ink">{config.identity.name}</span>
        {config.identity.role ? `, ${config.identity.role}` : ""} · speaks {language(config.languages.main)}
        {config.languages.extra.length ? `, switches to ${config.languages.extra.map(language).join(" or ")}` : ""}
      </p>
      {config.identity.about ? <p className="whitespace-pre-wrap text-foreground">{config.identity.about}</p> : null}

      <Block title="Opening line">
        <p className="rounded-lg bg-background px-3 py-2 text-ink">{openingSummary(script)}</p>
      </Block>

      {script.behaviour ? (
        <Block title="Agent behaviour">
          <p className="whitespace-pre-wrap rounded-lg border border-border px-3 py-2 text-foreground">{script.behaviour}</p>
        </Block>
      ) : null}

      <Block title="Call flow">
        {script.flow ? (
          <p className="whitespace-pre-wrap rounded-lg border border-border px-3 py-2 text-foreground">{script.flow}</p>
        ) : (
          <p className="text-muted">Not written yet. Write it in the editor.</p>
        )}
      </Block>

      {script.faqs.length ? (
        <Block title="Questions people ask">
          <ul className="space-y-1.5">
            {script.faqs.map((faq, i) => (
              <li key={i}>
                <span className="font-medium text-ink">{faq.question}</span> <span className="text-foreground">{faq.answer}</span>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}

      {script.endRules.length ? (
        <Block title="When to end the call">
          <ul className="list-disc space-y-0.5 pl-5 text-foreground">
            {script.endRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      {compiled.errors.length || compiled.warnings.length ? (
        <ul className="space-y-1.5">
          {[...compiled.errors, ...compiled.warnings].map((issue, i) => (
            <li key={i} className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              {issue.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
