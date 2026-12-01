/**
 * The Studio's description of an agent: who it is, how a call goes, how it sounds. Owners
 * edit it, and compileAgent() turns it into a voice provider's config on publish.
 *
 * Provider-neutral like AgentSettings, but a separate shape: AgentSettings was built for
 * Sarvam and never reaches a call, while every Studio agent runs on this. Stored in
 * agent_configs.draft and .published (phase 33) and always read through sanitizeAgentConfig,
 * so a field added later only needs a default here.
 */

import { BACKGROUND_SOUND_KEYS, type BackgroundSoundKey } from "@/lib/studio/background-sounds";
import { keyFromName } from "@/lib/voice/agent-settings";

/** Languages both the Studio and Cartesia's agents support, main ones first. */
export const STUDIO_LANGUAGES = [
  { code: "te", label: "Telugu" },
  { code: "hi", label: "Hindi" },
  { code: "en", label: "English" },
  { code: "ta", label: "Tamil" },
  { code: "kn", label: "Kannada" },
  { code: "ml", label: "Malayalam" },
  { code: "mr", label: "Marathi" },
  { code: "bn", label: "Bengali" },
  { code: "gu", label: "Gujarati" },
] as const;

export type StudioLanguage = (typeof STUDIO_LANGUAGES)[number]["code"];

/**
 * The only Studio languages a Cartesia agent can switch between mid-call (its multilingual set
 * is English, Spanish, French, Hindi and Japanese). Cartesia refuses extra languages for an agent
 * whose main language is any other, Telugu included, so its copy of the agent speaks that one only.
 */
export const SWITCHABLE_LANGUAGES: readonly StudioLanguage[] = ["en", "hi"];

/**
 * The languages an agent may switch to mid-call, by its main one. English and Hindi agents switch
 * between the two, as on Cartesia. A Telugu agent also switches to Hindi or English, on our own
 * engine only, which hears the caller's language and voices each reply in it (voice-agent/agent.py).
 * Other main languages speak only that language for now.
 */
export function switchLanguages(main: StudioLanguage): StudioLanguage[] {
  if (main === "te") return ["hi", "en"];
  return SWITCHABLE_LANGUAGES.includes(main) ? SWITCHABLE_LANGUAGES.filter((l) => l !== main) : [];
}

/**
 * How a call opens: "say" speaks the opening line word for word; "instruct" treats it as an
 * instruction, and the agent words its own opening from it on each call; "skip" says nothing
 * first and waits for the caller. "skip" keeps the line's text, for switching back.
 */
export type WelcomeMode = "say" | "instruct" | "skip";
export const WELCOME_MODES: readonly WelcomeMode[] = ["say", "instruct", "skip"];

/** Each choice in a few words, for the Studio and the version history. */
export const WELCOME_MODE_NAMES: Record<WelcomeMode, string> = {
  say: "Says the opening line word for word",
  instruct: "Opens the call in its own words, following the instruction",
  skip: "No opening line: waits for the caller to speak first",
};

/** The opening line said word for word when the call connects; empty when the agent doesn't speak first or words its own. */
export function spokenWelcome(script: { welcome: string; welcomeMode: WelcomeMode }): string {
  return script.welcomeMode === "say" ? script.welcome : "";
}

/** How the call opens, in one line for the Studio's summaries. */
export function openingSummary(script: { welcome: string; welcomeMode: WelcomeMode }): string {
  if (script.welcomeMode === "skip" || !script.welcome) return "None: the agent waits for the caller to speak.";
  return script.welcomeMode === "instruct" ? `In its own words, following: ${script.welcome}` : script.welcome;
}

/** The instruction the agent words its opening from; empty unless the opening line is one. */
export function welcomeInstruction(script: { welcome: string; welcomeMode: WelcomeMode }): string {
  return script.welcomeMode === "instruct" ? script.welcome : "";
}

export type Strictness = 1 | 2 | 3 | 4 | 5;

/** Shown beside the strictness dial; compileAgent() writes its own instruction per level. */
export const STRICTNESS_LABELS: Record<Strictness, string> = {
  1: "A loose guide: talk freely and cover the call flow when it fits",
  2: "Mostly free: keep the order, change the wording",
  3: "Balanced: follow the call flow in your own words",
  4: "Close: follow the call flow and stay near its example lines",
  5: "Word for word: say the lines as written",
};

/** Go to step `to` when the caller's answer matches `when`, written in plain words. */
export type StepBranch = { to: string; when: string };

/**
 * One step of the call flow as the Studio kept it until 15 Nov 2026, when the call flow became
 * one text box. Templates, the AI helpers and configs saved before then still arrive with steps;
 * sanitizeAgentConfig writes them into `script.flow` (stepsAsFlow).
 */
export type ScriptStep = {
  // Stable across renames, so branches keep pointing at the right step.
  key: string;
  label: string;
  prompt: string;
  // When the step is done, e.g. "they've told you their budget"; empty lets the agent judge.
  moveOnWhen: string;
  enabled: boolean;
  // Empty means "move on to the next step in order".
  next: StepBranch[];
};

export type Faq = { question: string; answer: string };

/** Transfer the call to `number` when the conversation matches `when`. The number is kept as typed; transferNumber() reads it. */
export type TransferRule = { number: string; when: string };

export type AgentConfig = {
  identity: { name: string; role: string; about: string };
  // The main language opens the call; the agent may switch to an extra one if the caller does.
  // Extra languages only exist when the main one is in SWITCHABLE_LANGUAGES.
  languages: { main: StudioLanguage; extra: StudioLanguage[] };
  script: {
    welcome: string;
    // What `welcome` is: words to say, an instruction to open from, or skipped (WelcomeMode).
    welcomeMode: WelcomeMode;
    // How the agent behaves on every call, in the owner's words: tone, manners, dos and don'ts.
    behaviour: string;
    // The call from start to finish, in the owner's words.
    flow: string;
    // Always empty once cleaned: steps that arrive are written into `flow` (see ScriptStep).
    steps: ScriptStep[];
    strictness: Strictness;
    faqs: Faq[];
    endRules: string[];
    builtInEndRule: boolean;
  };
  // The provider's own voice id; agent_configs.provider says which provider.
  voice: {
    voiceId: string;
    speed: number;
    volume: number;
    // A sound played quietly under the call (background-sounds.ts).
    background: { sound: BackgroundSoundKey | "none"; volume: number };
  };
  behaviour: {
    temperature: number;
    recordingNotice: boolean;
    aiDisclosure: boolean;
    maxCallMinutes: number;
    // Said when the call reaches maxCallMinutes; empty uses the platform's line.
    limitLine: string;
    timezone: string;
    // 0 means never ask "are you still there?".
    checkInAfterSeconds: number;
    endAfterSilenceSeconds: number;
  };
  // What the agent can do during a call besides talk (Cartesia's system tools).
  actions: {
    // The master switch: off, the agent only talks, whatever the others say.
    enabled: boolean;
    endCall: boolean;
    // Each number rings only once it is checked with a code call (transfer-numbers.ts).
    transfer: { enabled: boolean; rules: TransferRule[] };
    // Ends the call when it reaches voicemail, leaving `message` first when there is one.
    voicemail: { enabled: boolean; message: string };
    // Lets the caller ask for a moment without the agent talking over them.
    wait: boolean;
    // Lets the agent press keys on a phone menu.
    keypad: boolean;
    // Sends the business's WhatsApp message mid-call when its WhatsApp setup does; the master switch covers it.
    whatsappDuringCall: boolean;
    // Puts a visit agreed on the call into the business's Google Calendar. It happens after the
    // call, so the master switch doesn't cover it.
    calendarVisits: boolean;
  };
  // The prompt as the owner wrote it in Full prompt. Null builds it from the sections above;
  // once written, calls hear it as is. `builtFrom` is the built prompt's hash when the owner last
  // took it in, so the editor can say when the sections have changed since.
  prompt: { custom: string | null; builtFrom: string | null };
};

export const LIMITS = {
  name: 60,
  role: 80,
  // Room for a whole prompt brought in from an agent made before the Studio (adopt.ts).
  about: 12_000,
  welcome: 1000,
  behaviour: 10_000,
  // As long as a whole prompt may be, so steps written into it are never cut short.
  flow: 40_000,
  steps: 20,
  stepLabel: 60,
  stepPrompt: 6000,
  moveOnWhen: 300,
  branches: 5,
  branchWhen: 300,
  faqs: 50,
  faqQuestion: 300,
  faqAnswer: 1000,
  endRules: 20,
  endRule: 300,
  limitLine: 300,
  transferRules: 3,
  // Room for "+91 80 6535 4620" and the like, as typed.
  transferNumber: 20,
  transferWhen: 300,
  voicemailMessage: 300,
  extraLanguages: 2,
  // The whole script, checked by compileAgent() rather than per field.
  scriptChars: 40_000,
  // Past COMPILE_LIMITS.instructions compileAgent() refuses it; the extra room keeps a long paste
  // whole, so the owner sees why rather than losing its end.
  customPrompt: 60_000,
  speed: { min: 0.6, max: 1.5 },
  volume: { min: 0.5, max: 2 },
  // Cartesia takes 0 to 2; past 1 the sound starts to compete with the agent.
  backgroundVolume: { min: 0.05, max: 1 },
  temperature: { min: 0, max: 1 },
  maxCallMinutes: { min: 1, max: 30 },
  checkInAfterSeconds: { min: 3, max: 60 },
  endAfterSilenceSeconds: { min: 10, max: 600 },
} as const;

/**
 * How much the owner can write to the AI helpers (ai.ts): a new agent's description, a change to
 * ask for, and a script written elsewhere to paste in.
 */
export const AI_LIMITS = { description: 4000, instruction: 1500, pastedScript: 15_000 } as const;

/** Divya, a native Telugu voice on Cartesia, the voice of our live agent. */
export const DEFAULT_VOICE_ID = "292708e4-1200-4214-a3b7-f522a88c7284";

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  identity: { name: "New agent", role: "", about: "" },
  languages: { main: "te", extra: [] },
  script: { welcome: "", welcomeMode: "say", behaviour: "", flow: "", steps: [], strictness: 3, faqs: [], endRules: [], builtInEndRule: true },
  // 0.4 keeps a background sound about 20 dB under the agent's voice on a call (measured 2026-10-25).
  voice: { voiceId: DEFAULT_VOICE_ID, speed: 1, volume: 1, background: { sound: "none", volume: 0.4 } },
  behaviour: {
    // The value our live Telugu agent was tuned to.
    temperature: 0.1,
    recordingNotice: false,
    aiDisclosure: true,
    maxCallMinutes: 10,
    limitLine: "",
    timezone: "Asia/Kolkata",
    checkInAfterSeconds: 8,
    endAfterSilenceSeconds: 30,
  },
  actions: {
    enabled: true,
    endCall: true,
    transfer: { enabled: false, rules: [] },
    voicemail: { enabled: false, message: "" },
    wait: false,
    keypad: false,
    whatsappDuringCall: true,
    calendarVisits: true,
  },
  prompt: { custom: null, builtFrom: null },
};

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

// Text keeps its line breaks: a step's prompt is often several lines.
function text(value: unknown, max: number, fallback = ""): string {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}

function num(value: unknown, range: { min: number; max: number }, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (value === null || value === "" || !Number.isFinite(n)) return fallback;
  return Math.round(Math.min(range.max, Math.max(range.min, n)) * 100) / 100;
}

function isLanguage(value: unknown): value is StudioLanguage {
  return typeof value === "string" && STUDIO_LANGUAGES.some((l) => l.code === value);
}

function isTimezone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function sanitizeSteps(value: unknown): ScriptStep[] {
  if (!Array.isArray(value)) return [];

  // First pass: keep real steps and give each a unique key, so branches can be checked after.
  // Branches may name a step by the key it arrived with (an AI draft's "Qualify Need") or by
  // its label, so remember which of those became which clean key. Clean keys always win.
  const steps: (ScriptStep & { rawNext: unknown })[] = [];
  const keys = new Set<string>();
  const keyFor = new Map<string, string>();
  for (const item of value) {
    const s = obj(item);
    const label = text(s.label, LIMITS.stepLabel);
    const prompt = text(s.prompt, LIMITS.stepPrompt);
    if (!label && !prompt) continue;
    const rawKey = typeof s.key === "string" ? s.key : "";
    // 36 leaves room for a "_12" suffix inside keyFromName's 40, so a second pass keeps every key.
    const base = keyFromName(rawKey || label).slice(0, 36) || "step";
    let key = base;
    for (let n = 2; keys.has(key); n++) key = `${base}_${n}`;
    keys.add(key);
    if (rawKey && !keyFor.has(rawKey)) keyFor.set(rawKey, key);
    keyFor.set(key, key);
    if (label && !keyFor.has(label)) keyFor.set(label, key);
    steps.push({
      key,
      label: label || `Step ${steps.length + 1}`,
      prompt,
      moveOnWhen: text(s.moveOnWhen, LIMITS.moveOnWhen),
      enabled: bool(s.enabled, true),
      next: [],
      rawNext: s.next,
    });
    if (steps.length === LIMITS.steps) break;
  }

  return steps.map(({ rawNext, ...step }) => {
    const seen = new Set<string>();
    const next: StepBranch[] = [];
    for (const item of Array.isArray(rawNext) ? rawNext : []) {
      const b = obj(item);
      const to = typeof b.to === "string" ? keyFor.get(b.to) ?? "" : "";
      const when = text(b.when, LIMITS.branchWhen);
      // A branch must lead to another step that exists, and say when to take it.
      if (!keys.has(to) || to === step.key || !when || seen.has(to)) continue;
      seen.add(to);
      next.push({ to, when });
      if (next.length === LIMITS.branches) break;
    }
    return { ...step, next };
  });
}

// A label that only numbers the step ("Step 0") says nothing the flow's own numbering doesn't.
const NUMBER_ONLY_LABEL = /^step\s*\d+$/i;

/**
 * Steps as call-flow text, numbered in order, each with its instructions, when to move on and its
 * jumps, as calls heard them. Steps switched off are left out, as calls never heard them.
 */
export function stepsAsFlow(steps: ScriptStep[]): string {
  const on = steps.filter((s) => s.enabled);
  const number = new Map(on.map((s, i) => [s.key, i + 1]));
  return on
    .map((step, i) => {
      const label = step.label && !NUMBER_ONLY_LABEL.test(step.label) ? `: ${step.label}` : "";
      const jumps = step.next.flatMap((b) => {
        const to = number.get(b.to);
        return to ? [`If ${b.when}, go to step ${to}.`] : [];
      });
      return [`Step ${i + 1}${label}`, step.prompt, step.moveOnWhen ? `Move on when ${step.moveOnWhen}.` : "", ...jumps].filter(Boolean).join("\n");
    })
    .join("\n\n");
}

function sanitizeFaqs(value: unknown): Faq[] {
  if (!Array.isArray(value)) return [];
  const out: Faq[] = [];
  for (const item of value) {
    const f = obj(item);
    const question = text(f.question, LIMITS.faqQuestion);
    const answer = text(f.answer, LIMITS.faqAnswer);
    if (!question || !answer) continue;
    out.push({ question, answer });
    if (out.length === LIMITS.faqs) break;
  }
  return out;
}

function sanitizeEndRules(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const rules = value.map((r) => text(r, LIMITS.endRule)).filter(Boolean);
  return [...new Set(rules)].slice(0, LIMITS.endRules);
}

// A rule with a number that can't ring, or one used twice, is kept so the owner sees it and its warning.
function sanitizeTransferRules(value: unknown): TransferRule[] {
  if (!Array.isArray(value)) return [];
  const out: TransferRule[] = [];
  for (const item of value) {
    const r = obj(item);
    const number = text(r.number, LIMITS.transferNumber);
    const when = text(r.when, LIMITS.transferWhen);
    if (!number && !when) continue;
    out.push({ number, when });
    if (out.length === LIMITS.transferRules) break;
  }
  return out;
}

function strictness(value: unknown, fallback: Strictness): Strictness {
  const n = Math.round(Number(value));
  return n >= 1 && n <= 5 ? (n as Strictness) : fallback;
}

/**
 * Fills gaps with defaults and clamps everything into range, so stored JSON from any
 * version (or a hand-edited request) is always safe to compile. Running it twice gives the
 * same result as running it once.
 */
export function sanitizeAgentConfig(value: unknown): AgentConfig {
  const raw = obj(value);
  const d = DEFAULT_AGENT_CONFIG;

  const identity = obj(raw.identity);
  const languages = obj(raw.languages);
  const script = obj(raw.script);
  const voice = obj(raw.voice);
  const background = obj(voice.background);
  const behaviour = obj(raw.behaviour);
  const actions = obj(raw.actions);
  const transfer = obj(actions.transfer);
  const voicemail = obj(actions.voicemail);
  const prompt = obj(raw.prompt);
  const custom = typeof prompt.custom === "string" ? text(prompt.custom, LIMITS.customPrompt) : null;

  const main = isLanguage(languages.main) ? languages.main : d.languages.main;
  // Only the languages this main one switches to (never the main one itself).
  const allowed = switchLanguages(main);
  const switchable = (l: unknown): l is StudioLanguage => isLanguage(l) && allowed.includes(l);
  const extra = Array.isArray(languages.extra)
    ? [...new Set(languages.extra.filter(switchable))].slice(0, LIMITS.extraLanguages)
    : d.languages.extra.filter(switchable);

  const welcome = text(script.welcome, LIMITS.welcome);
  // Steps from a template, an AI helper or a config saved before the call flow was one box.
  const flow = text(script.flow, LIMITS.flow) || stepsAsFlow(sanitizeSteps(script.steps)).slice(0, LIMITS.flow);
  const voiceId = typeof voice.voiceId === "string" && /^[\w-]{6,64}$/.test(voice.voiceId) ? voice.voiceId : d.voice.voiceId;
  // Blank or 0 turns the check-in off, as in Cartesia's editor; a missing field keeps the default.
  const checkInOff = "checkInAfterSeconds" in behaviour && Number(behaviour.checkInAfterSeconds) === 0;

  return {
    identity: {
      name: text(identity.name, LIMITS.name) || d.identity.name,
      role: text(identity.role, LIMITS.role),
      about: text(identity.about, LIMITS.about),
    },
    languages: { main, extra },
    script: {
      welcome,
      // Configs from before the choice existed: a line was said as written, and none meant waiting.
      welcomeMode: WELCOME_MODES.includes(script.welcomeMode as WelcomeMode) ? (script.welcomeMode as WelcomeMode) : welcome ? "say" : "skip",
      behaviour: text(script.behaviour, LIMITS.behaviour),
      flow,
      steps: [],
      strictness: strictness(script.strictness, d.script.strictness),
      faqs: sanitizeFaqs(script.faqs),
      endRules: sanitizeEndRules(script.endRules),
      builtInEndRule: bool(script.builtInEndRule, d.script.builtInEndRule),
    },
    voice: {
      voiceId,
      speed: num(voice.speed, LIMITS.speed, d.voice.speed),
      volume: num(voice.volume, LIMITS.volume, d.voice.volume),
      background: {
        sound: BACKGROUND_SOUND_KEYS.includes(background.sound as BackgroundSoundKey) ? (background.sound as BackgroundSoundKey) : "none",
        volume: num(background.volume, LIMITS.backgroundVolume, d.voice.background.volume),
      },
    },
    behaviour: {
      temperature: num(behaviour.temperature, LIMITS.temperature, d.behaviour.temperature),
      recordingNotice: bool(behaviour.recordingNotice, d.behaviour.recordingNotice),
      aiDisclosure: bool(behaviour.aiDisclosure, d.behaviour.aiDisclosure),
      maxCallMinutes: Math.round(num(behaviour.maxCallMinutes, LIMITS.maxCallMinutes, d.behaviour.maxCallMinutes)),
      limitLine: text(behaviour.limitLine, LIMITS.limitLine),
      timezone: isTimezone(behaviour.timezone) ? behaviour.timezone : d.behaviour.timezone,
      checkInAfterSeconds: checkInOff
        ? 0
        : Math.round(num(behaviour.checkInAfterSeconds, LIMITS.checkInAfterSeconds, d.behaviour.checkInAfterSeconds)),
      endAfterSilenceSeconds: Math.round(
        num(behaviour.endAfterSilenceSeconds, LIMITS.endAfterSilenceSeconds, d.behaviour.endAfterSilenceSeconds)
      ),
    },
    actions: {
      enabled: bool(actions.enabled, d.actions.enabled),
      endCall: bool(actions.endCall, d.actions.endCall),
      transfer: { enabled: bool(transfer.enabled, d.actions.transfer.enabled), rules: sanitizeTransferRules(transfer.rules) },
      voicemail: { enabled: bool(voicemail.enabled, d.actions.voicemail.enabled), message: text(voicemail.message, LIMITS.voicemailMessage) },
      wait: bool(actions.wait, d.actions.wait),
      keypad: bool(actions.keypad, d.actions.keypad),
      whatsappDuringCall: bool(actions.whatsappDuringCall, d.actions.whatsappDuringCall),
      calendarVisits: bool(actions.calendarVisits, d.actions.calendarVisits),
    },
    prompt: {
      custom,
      builtFrom: custom !== null && typeof prompt.builtFrom === "string" && /^[0-9a-f]{1,32}$/.test(prompt.builtFrom) ? prompt.builtFrom : null,
    },
  };
}

/**
 * A script pasted into the editor: one copied from another agent ({ script }), a whole agent's
 * config, or a bare script. Cleaned like any stored config; null when it holds nothing to use.
 */
export function scriptFromPaste(text: string): AgentConfig["script"] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const raw = obj(parsed);
  const script = sanitizeAgentConfig({ script: "script" in raw ? raw.script : raw }).script;
  return script.welcome || script.behaviour || script.flow || script.faqs.length ? script : null;
}

/**
 * Applies a partial edit. Each group (identity, script, voice...) merges one level deep, so
 * changing the welcome line keeps the steps; lists such as steps replace whole, and so do the
 * groups inside a group: a patch with actions.transfer replaces the whole transfer setting.
 */
export function mergeAgentConfig(current: AgentConfig, changes: unknown): AgentConfig {
  const patch = obj(changes);
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    const existing = (current as Record<string, unknown>)[key];
    merged[key] =
      existing && typeof existing === "object" && !Array.isArray(existing) && value && typeof value === "object" && !Array.isArray(value)
        ? { ...existing, ...value }
        : value;
  }
  return sanitizeAgentConfig(merged);
}
