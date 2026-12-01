/**
 * The Studio's AI helpers: drafting an agent from the owner's description, changing a script the
 * way the owner asks, and bringing in a script written elsewhere. Gemini answers in a fixed JSON
 * shape; the answer is cleaned like any stored config and checked by the compiler, and asked again
 * once when it has problems. Nothing is saved here: the owner reviews the result first.
 */

import {
  AI_LIMITS,
  STUDIO_LANGUAGES,
  sanitizeAgentConfig,
  type AgentConfig,
  type StudioLanguage,
} from "@/lib/studio/agent-config";
import { compileAgent, type CompileIssue } from "@/lib/studio/compile";
import { parseJsonObject, studioGemini, type Message, type StudioModel } from "@/lib/studio/model";
import { bareQuestions, fitPastedScript, leftoverPlaceholders, madeUpQuestions } from "@/lib/studio/pasted-script";
import { DRAFT_AGENT_PROMPT } from "@/lib/studio/prompts/draft-agent";
import { IMPORT_SCRIPT_PROMPT } from "@/lib/studio/prompts/import-script";
import { REVISE_SCRIPT_PROMPT } from "@/lib/studio/prompts/revise-script";
import { AGENT_PURPOSES, templateDraft, type AgentTemplate, type WizardChoice } from "@/lib/studio/templates";
import { replyText } from "@/lib/voice/analysis-model";

export type { StudioModel };

export type AiResult<T> = { ok: true; value: T; warnings: CompileIssue[] } | { ok: false; error: string };

type Business = { name: string; industry: string | null };

const STEP = {
  type: "object",
  required: ["key", "label", "prompt", "moveOnWhen", "enabled", "next"],
  properties: {
    key: { type: "string" },
    label: { type: "string" },
    prompt: { type: "string" },
    moveOnWhen: { type: "string" },
    enabled: { type: "boolean" },
    next: {
      type: "array",
      items: { type: "object", required: ["to", "when"], properties: { to: { type: "string" }, when: { type: "string" } } },
    },
  },
};

const SCRIPT = {
  type: "object",
  required: ["welcome", "steps", "faqs", "endRules", "strictness"],
  properties: {
    welcome: { type: "string" },
    steps: { type: "array", items: STEP },
    faqs: {
      type: "array",
      items: { type: "object", required: ["question", "answer"], properties: { question: { type: "string" }, answer: { type: "string" } } },
    },
    endRules: { type: "array", items: { type: "string" } },
    strictness: { type: "integer" },
  },
};

const DRAFT = {
  type: "object",
  required: ["role", "about", "script"],
  properties: { role: { type: "string" }, about: { type: "string" }, script: SCRIPT },
};

// A script as the Conversation tab holds it since 15 Nov 2026: behaviour and call flow as text.
// A new draft still comes back in steps (SCRIPT), which sanitizeAgentConfig writes into the flow.
const REVISED = {
  type: "object",
  required: ["welcome", "behaviour", "flow", "faqs", "endRules", "strictness"],
  properties: {
    welcome: SCRIPT.properties.welcome,
    behaviour: { type: "string" },
    flow: { type: "string" },
    faqs: SCRIPT.properties.faqs,
    endRules: SCRIPT.properties.endRules,
    strictness: SCRIPT.properties.strictness,
  },
};

// A pasted script keeps the owner's own strictness and built-in end rule, so the model isn't asked for
// them. Nor for when to move on: a gate the owner didn't write would be the model's guess, and a
// sentence that says when to move on stays in the step's own words anyway. The owner's rules for
// the whole call and the lines left out come back on their own, so code can place them and check
// them (pasted-script.ts).
const IMPORTED = {
  type: "object",
  required: ["script", "leftOut", "notes"],
  properties: {
    script: {
      type: "object",
      required: ["welcome", "callRules", "steps", "faqs", "endRules"],
      properties: {
        welcome: SCRIPT.properties.welcome,
        callRules: { type: "string" },
        steps: {
          type: "array",
          items: {
            type: "object",
            required: ["key", "label", "prompt", "next"],
            properties: { key: STEP.properties.key, label: STEP.properties.label, prompt: STEP.properties.prompt, next: STEP.properties.next },
          },
        },
        faqs: SCRIPT.properties.faqs,
        endRules: SCRIPT.properties.endRules,
      },
    },
    leftOut: {
      type: "array",
      items: { type: "object", required: ["line", "why"], properties: { line: { type: "string" }, why: { type: "string" } } },
    },
    notes: { type: "array", items: { type: "string" } },
  },
};

function gemini(schema: object): StudioModel | null {
  return studioGemini(schema, 0.4);
}

function languageName(code: StudioLanguage): string {
  return STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

/** What the model sends back about a draft that needs another go: compile errors and placeholders nothing fills. */
function fixable(issues: { errors: CompileIssue[]; warnings: CompileIssue[] }): CompileIssue[] {
  return [...issues.errors, ...issues.warnings.filter((w) => ["unknown_variable", "leftover_placeholder", "lost_fact", "made_up_question"].includes(w.code))];
}

/** How bad an answer's problems are: one that breaks the script, then a placeholder the agent would read out, then the rest. */
function weight(issues: { errors: CompileIssue[]; warnings: CompileIssue[] }): number {
  return fixable(issues).reduce((sum, i) => sum + (issues.errors.includes(i) ? 100 : ["unknown_variable", "leftover_placeholder"].includes(i.code) ? 10 : 1), 0);
}

/**
 * A script helper's issues without placeholders outside the script, such as one in the agent's
 * About text: the model only answers with the script, so asking it again can't fix those.
 */
function inScript(issues: { errors: CompileIssue[]; warnings: CompileIssue[] }) {
  return { errors: issues.errors, warnings: issues.warnings.filter((w) => w.code !== "unknown_variable" || w.field?.startsWith("script.")) };
}

type AskOptions = {
  /** Added to the request to fix problems, to say how. */
  hint?: string;
  /** How long one answer may take, and all of them together, in ms. */
  timeoutMs?: number;
  totalMs?: number;
};

/**
 * Asks the model, reads its answer with `read`, and checks it with `check`. When the answer can't
 * be read or has problems, the model is asked once more with what was wrong, unless too little
 * time is left for it, in which case the first answer stands with its warnings. Of two answers,
 * the one with fewer problems is kept: a second go can come back worse.
 */
async function askTwice<T>(
  model: StudioModel,
  messages: Message[],
  read: (answer: Record<string, unknown>) => T,
  check: (value: T) => { errors: CompileIssue[]; warnings: CompileIssue[] },
  { hint, timeoutMs, totalMs }: AskOptions = {}
): Promise<AiResult<T>> {
  const started = Date.now();
  let last: { value: T; warnings: CompileIssue[]; errors: CompileIssue[] } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = totalMs ? totalMs - (Date.now() - started) : Infinity;
    const timeout = Math.min(timeoutMs ?? Infinity, left);
    if (attempt && timeout < 20_000) break;
    let content: unknown;
    try {
      content = (await model.invoke(messages, Number.isFinite(timeout) ? { timeout } : undefined)).content;
    } catch (err) {
      console.warn(`[Studio AI] Gemini failed (attempt ${attempt + 1}): ${(err as Error).message}`);
      continue;
    }
    const answer = parseJsonObject(content);
    if (!answer) {
      messages = [...messages, ["ai", replyText(content)], ["human", "That wasn't JSON in the shape asked for. Answer again with the whole JSON."]];
      continue;
    }
    const value = read(answer);
    const issues = check(value);
    const problems = fixable(issues);
    if (!last || weight(issues) <= weight(last)) last = { value, warnings: issues.warnings, errors: issues.errors };
    if (!problems.length) break;
    messages = [
      ...messages,
      ["ai", JSON.stringify(answer)],
      ["human", `Fix these problems and answer again with the whole JSON:\n${problems.map((p) => `- ${p.message}`).join("\n")}${hint ? `\n\n${hint}` : ""}`],
    ];
  }
  if (!last || last.errors.length) return { ok: false, error: "The AI couldn't write a usable script this time. Try again, or write it yourself." };
  return { ok: true, value: last.value, warnings: last.warnings };
}

export type DraftRequest = {
  choice: WizardChoice;
  description: string;
  template: AgentTemplate | null;
  business: Business;
};

function draftRequestText(r: DraftRequest): string {
  const purpose = AGENT_PURPOSES.find((p) => p.key === r.choice.purpose)!;
  const extra = r.choice.extra.length ? `; it switches to ${r.choice.extra.map(languageName).join(" or ")} if the caller does` : "";
  const lines = [
    `Business: ${r.business.name}${r.business.industry ? ` (${r.business.industry})` : ""}`,
    `What the agent does: ${purpose.label}. ${purpose.hint}`,
    `The agent's name: ${r.choice.name}`,
    `Main language: ${languageName(r.choice.language)}${extra}`,
    "",
    "The owner's description:",
    `"""\n${r.description.slice(0, AI_LIMITS.description)}\n"""`,
  ];
  if (r.template) {
    const seed = templateDraft(r.template, r.choice);
    lines.push("", `Template to start from (${r.template.label}):`, JSON.stringify({ role: seed.identity.role, about: seed.identity.about, script: seed.script }));
  }
  return lines.join("\n");
}

/** A whole agent from the owner's description: role, description and script, on top of the wizard's choices. */
export async function draftAgent(request: DraftRequest, model: StudioModel | null = gemini(DRAFT)): Promise<AiResult<AgentConfig>> {
  if (!model) return { ok: false, error: "Drafting with AI isn't available right now. Start from a template instead." };
  // The wizard's choices (name, languages) and the defaults (voice, timers) stay as they are.
  const base = templateDraft(request.template, request.choice);
  return askTwice(
    model,
    [
      ["system", DRAFT_AGENT_PROMPT],
      ["human", draftRequestText(request)],
    ],
    (answer) => {
      const role = typeof answer.role === "string" && answer.role.trim() ? answer.role : base.identity.role;
      const about = typeof answer.about === "string" ? answer.about : base.identity.about;
      return sanitizeAgentConfig({ ...base, identity: { ...base.identity, role, about }, script: answer.script });
    },
    (config) => compileAgent({ config, business: request.business })
  );
}

export type ReviseRequest = { config: AgentConfig; instruction: string; business: Business };

/** The script with the owner's requested change made; everything else in the config is left alone. */
export async function reviseScript(request: ReviseRequest, model: StudioModel | null = gemini(REVISED)): Promise<AiResult<AgentConfig["script"]>> {
  if (!model) return { ok: false, error: "Changing the script with AI isn't available right now." };
  const { config } = request;
  const who = `${config.identity.name}${config.identity.role ? `, ${config.identity.role}` : ""} at ${request.business.name}`;
  return askTwice(
    model,
    [
      ["system", REVISE_SCRIPT_PROMPT],
      [
        "human",
        [
          `Agent: ${who}. Main language: ${languageName(config.languages.main)}.`,
          "",
          "Current script:",
          // Steps are always empty once cleaned; the call flow is in `flow`.
          JSON.stringify({ ...config.script, steps: undefined }),
          "",
          "The owner's request:",
          `"""\n${request.instruction.slice(0, AI_LIMITS.instruction)}\n"""`,
        ].join("\n"),
      ],
    ],
    (answer) => {
      // The AI rewrites the words; whether the opening line is said, followed or skipped stays the
      // owner's choice, unless the AI wrote a line where a skipped agent had none.
      const script = sanitizeAgentConfig({ script: answer }).script;
      const was = config.script.welcomeMode;
      return { ...script, welcomeMode: was === "skip" && script.welcome && !config.script.welcome ? "say" : was };
    },
    (script) => inScript(compileAgent({ config: { ...config, script }, business: request.business }))
  );
}

export type ImportRequest = { config: AgentConfig; text: string; business: Business };

export type ImportedScript = { script: AgentConfig["script"]; notes: string[] };

// A greeting somewhere in a pasted script, as the start of a word in any alphabet ("\b" only knows
// English letters), so "నమస్కారమండి" and "Helo" too.
const GREETS =
  /(?<![\p{L}\p{M}])(?:hello|helo|hey|namaste|namaskar|vanakk?am|good (?:morning|afternoon|evening|day)|thank you for calling|నమస్కార|నమస్తే|హలో|హాయ్|नमस्ते|नमस्कार|हैलो|हेलो|हलो|हाय|வணக்கம்|ஹலோ|ஹாய்)/iu;
// "Hi" opening a line or a quote, before a name, a placeholder or a comma: the Hinglish "hi" of
// "price hi batao" means "only". (No "i" flag, under which \p{Lu} matches small letters too.)
const SAYS_HI = /(?:^[\s>*•-]*|["“'‘:]\s*)[Hh][Ii]+(?=[\s,!]+(?:[{[<\p{Lu}]|(?:sir|madam|ji|andi|there)\b)|\s*[,!])/mu;
// How many notes the owner sees; past that, a last line says how many more there are.
const MAX_NOTES = 12;

/**
 * A script the owner wrote elsewhere, split into the Studio's opening line, call flow, questions and
 * end rules in their own words. The notes tell the owner what was changed to make it work on a call.
 */
export async function importScript(
  request: ImportRequest,
  // The whole script comes back in the answer, so it gets far more room than an edit does.
  model: StudioModel | null = studioGemini(IMPORTED, 0.1, 32_768)
): Promise<AiResult<ImportedScript>> {
  if (!model) return { ok: false, error: "Reading a pasted script with AI isn't available right now. Write the call flow by hand instead." };
  const { config } = request;
  const text = request.text.slice(0, AI_LIMITS.pastedScript);
  const result = await askTwice(
    model,
    [
      ["system", IMPORT_SCRIPT_PROMPT],
      [
        "human",
        [
          `Agent's name: ${config.identity.name}${config.identity.role ? ` (${config.identity.role})` : ""}. Business: ${request.business.name}. Main language: ${languageName(config.languages.main)}.`,
          `The platform's built-in end rule (end when the caller says goodbye, has what they need, or asks not to be called) is ${config.script.builtInEndRule ? "on" : "off"}.`,
          "",
          "The pasted script:",
          `"""\n${text}\n"""`,
        ].join("\n"),
      ],
    ],
    (answer) => {
      const fitted = fitPastedScript(answer, text, request.business.name, config.script.builtInEndRule);
      // The agent behaviour box is the owner's own, so a pasted script leaves it as it is.
      const script = sanitizeAgentConfig({
        script: { ...fitted.script, behaviour: config.script.behaviour, strictness: config.script.strictness, builtInEndRule: config.script.builtInEndRule },
      }).script;
      return { script, notes: fitted.notes, always: fitted.always, lost: fitted.lost };
    },
    ({ script, lost }) => {
      const issues = inScript(compileAgent({ config: { ...config, script }, business: request.business }));
      const leftover = leftoverPlaceholders(script).map(
        ({ token, where }): CompileIssue => ({
          code: "leftover_placeholder",
          message: `${token} in ${where} is a placeholder nothing fills on a call. Write it as one of the placeholders a call fills, or take it out.`,
          field: "script",
        })
      );
      const dropped = lost.map(
        ({ line, words }): CompileIssue => ({
          code: "lost_fact",
          message: `This line of the script lost "${words.join('", "')}": "${line}". Put those words back where they belong, as written, and keep the rest of your answer as it is: a placeholder you took out stays out.`,
          field: "script",
        })
      );
      // A script that greets someone has an opening line; an empty one is then more often a slip than the script's.
      const opening: CompileIssue[] =
        script.welcome || !(GREETS.test(text) || SAYS_HI.test(text))
          ? []
          : [{ code: "lost_fact", message: "The opening line is empty. If the script has a line said first when the call connects, put it in welcome word for word, and not in the first step.", field: "script.welcome" }];
      const madeUp = madeUpQuestions(script, text).map(
        (question): CompileIssue => ({
          code: "made_up_question",
          message: `The question "${question}" isn't in the script. Only a questions or objections section goes in faqs, in its own words: put this part back where the script has it, word for word.`,
          field: "script",
        })
      );
      const bare = bareQuestions(script).map(
        (question): CompileIssue => ({
          code: "made_up_question",
          message: `The question "${question}" doesn't say what the caller asks. An "If they ask …, say …" line in an ordinary section stays in that section's step: put it back there, word for word.`,
          field: "script",
        })
      );
      return { errors: issues.errors, warnings: [...issues.warnings, ...leftover, ...dropped, ...opening, ...madeUp, ...bare] };
    },
    {
      hint: "When you take a placeholder out, reword only the few words around it so the sentence still reads naturally and makes sense without the value: a sentence that states the value becomes a question that asks for it, and words that only pointed at the value go with it. Keep everything else exactly as it was.",
      // The route has 120 s; a slow first answer still leaves room for the second.
      timeoutMs: 60_000,
      totalMs: 100_000,
    }
  );
  if (!result.ok) return result;
  const { script, notes, always } = result.value;
  // A placeholder the AI couldn't place stays in the script, so the owner hears of it with the checks.
  const unfilled = [...new Set(result.warnings.filter((w) => w.code === "unknown_variable" && w.field?.startsWith("script.")).map((w) => w.message))];
  const first = [...notes.slice(0, always), ...unfilled];
  // The checks and what was moved always show; of the AI's own notes and the lines left out, what fits.
  const rest = notes.slice(always);
  const room = Math.max(1, MAX_NOTES - first.length);
  const shown = rest.length > room ? [...rest.slice(0, room - 1), `And ${rest.length - room + 1} more changes: check the script against your text.`] : rest;
  return { ...result, value: { script, notes: [...first, ...shown] } };
}
