"use client";

import { FieldIssues, Row, Section, TextArea, Toggle, input } from "@/components/studio/fields";
import { LIMITS, STUDIO_LANGUAGES, switchLanguages, type AgentConfig, type StudioLanguage } from "@/lib/studio/agent-config";
import type { CompileIssue } from "@/lib/studio/compile";

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "UTC"];

function label(code: StudioLanguage): string {
  return STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

export function SettingsTab({ config, issues, onChange }: { config: AgentConfig; issues: CompileIssue[]; onChange: (config: AgentConfig) => void }) {
  const { identity, languages, behaviour } = config;
  const setIdentity = (changes: Partial<AgentConfig["identity"]>) => onChange({ ...config, identity: { ...identity, ...changes } });
  const setBehaviour = (changes: Partial<AgentConfig["behaviour"]>) => onChange({ ...config, behaviour: { ...behaviour, ...changes } });
  const others = switchLanguages(languages.main);
  const canSwitch = others.length > 0;

  return (
    <div className="space-y-8">
      <Section title="Who the agent is">
        <div className="divide-y divide-border">
          <Row label="Name" hint="The name the agent gives on calls.">
            <input value={identity.name} maxLength={LIMITS.name} onChange={(e) => setIdentity({ name: e.target.value })} className={input} aria-label="Name" />
          </Row>
          <Row label="Role" hint={`For example "a sales executive" or "the clinic's receptionist".`}>
            <input value={identity.role} maxLength={LIMITS.role} onChange={(e) => setIdentity({ role: e.target.value })} className={input} aria-label="Role" />
          </Row>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-ink">What the agent should know about the business and its job</p>
          <TextArea label="About" value={identity.about} max={LIMITS.about} rows={5} onChange={(about) => setIdentity({ about })} />
        </div>
        <FieldIssues issues={issues.filter((i) => i.field === "identity")} />
      </Section>

      <Section title="Language">
        <div className="divide-y divide-border">
          <Row label="Main language" hint="The language the agent opens the call in.">
            <select
              aria-label="Main language"
              value={languages.main}
              onChange={(e) => {
                const main = e.target.value as StudioLanguage;
                onChange({ ...config, languages: { main, extra: languages.extra.filter((l) => switchLanguages(main).includes(l)) } });
              }}
              className={input}
            >
              {STUDIO_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Row>
          <Row
            label="Switch languages"
            hint={
              canSwitch
                ? languages.main === "te"
                  ? "Let the agent answer in Hindi or English when the caller speaks it. A few English words mixed into Telugu keep it in Telugu."
                  : "Let the agent switch if the caller speaks another language."
                : `A ${label(languages.main)} agent speaks ${label(languages.main)}, with the everyday English words people mix in. Switching mid-call works for Telugu, English and Hindi agents.`
            }
          >
            {canSwitch ? (
              <div className="space-y-2">
                {others.map((code) => (
                  <label key={code} className="flex items-center justify-between gap-3 text-sm">
                    {label(code)}
                    <Toggle
                      checked={languages.extra.includes(code)}
                      onChange={(on) =>
                        onChange({ ...config, languages: { ...languages, extra: on ? [...languages.extra, code] : languages.extra.filter((l) => l !== code) } })
                      }
                      label={`Switch to ${label(code)}`}
                    />
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-right text-sm text-muted">Not available</p>
            )}
          </Row>
        </div>
      </Section>

      <Section title="On every call">
        <div className="divide-y divide-border">
          <Row label="Say it's an AI when asked" hint="If a caller asks whether they're talking to a person, the agent answers honestly.">
            <Toggle checked={behaviour.aiDisclosure} onChange={(aiDisclosure) => setBehaviour({ aiDisclosure })} label="AI disclosure" />
          </Row>
          <Row label="Recording notice" hint="The agent tells the caller early on that the call is recorded.">
            <Toggle checked={behaviour.recordingNotice} onChange={(recordingNotice) => setBehaviour({ recordingNotice })} label="Recording notice" />
          </Row>
          <Row label="Longest call, in minutes" hint="The agent wraps up once a call runs this long.">
            <input
              type="number"
              min={LIMITS.maxCallMinutes.min}
              max={LIMITS.maxCallMinutes.max}
              value={behaviour.maxCallMinutes}
              onChange={(e) => setBehaviour({ maxCallMinutes: Number(e.target.value) })}
              className={input}
              aria-label="Longest call in minutes"
            />
          </Row>
          <Row label="What to say at the limit" hint="Leave empty and the agent wraps up politely in its own words.">
            <input value={behaviour.limitLine} maxLength={LIMITS.limitLine} onChange={(e) => setBehaviour({ limitLine: e.target.value })} className={input} aria-label="Line at the limit" />
          </Row>
          <Row label="Check in after silence, in seconds" hint={'The agent asks "are you still there?" after this long. 0 turns it off.'}>
            <input
              type="number"
              min={0}
              max={LIMITS.checkInAfterSeconds.max}
              value={behaviour.checkInAfterSeconds}
              onChange={(e) => setBehaviour({ checkInAfterSeconds: Number(e.target.value) })}
              className={input}
              aria-label="Check in after silence"
            />
          </Row>
          <Row label="End after silence, in seconds" hint="The call ends if nobody speaks for this long (20 to 240).">
            <input
              type="number"
              min={20}
              max={240}
              value={behaviour.endAfterSilenceSeconds}
              onChange={(e) => setBehaviour({ endAfterSilenceSeconds: Number(e.target.value) })}
              className={input}
              aria-label="End after silence"
            />
          </Row>
          <Row label="Time zone" hint="Used when the agent talks about today, tomorrow or a time.">
            <select value={behaviour.timezone} onChange={(e) => setBehaviour({ timezone: e.target.value })} className={input} aria-label="Time zone">
              {[...new Set([behaviour.timezone, ...TIMEZONES])].map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Creativity" hint="Low keeps answers steady and close to your script; high makes them more varied.">
            <input
              type="range"
              min={LIMITS.temperature.min}
              max={LIMITS.temperature.max}
              step={0.1}
              value={behaviour.temperature}
              onChange={(e) => setBehaviour({ temperature: Number(e.target.value) })}
              className="w-full accent-accent"
              aria-label="Creativity"
            />
          </Row>
        </div>
        <FieldIssues issues={issues.filter((i) => i.field?.startsWith("behaviour."))} />
      </Section>
    </div>
  );
}
