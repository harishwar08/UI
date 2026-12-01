/**
 * Fitting a pasted script, as the AI split it (importScript in ai.ts), to what an agent can hold
 * without losing the owner's words. Slips in the AI's copy are put back from the pasted text, an
 * opening line repeated in the first step comes out of the step, the owner's rules for the whole
 * call go at the top of the first step, a section too long for one step becomes two, and more
 * sections than an agent can have are joined. End rules the AI lost are put back. What the owner
 * should know about gets a note, and the AI's own notes and its list of lines it left out are
 * checked against what it kept. The result still goes through sanitizeAgentConfig.
 */

import { LIMITS } from "@/lib/studio/agent-config";
import { PICKER_VARIABLES } from "@/lib/studio/variables";
import { GENERIC_ENQUIRY } from "@/lib/voice/agent-settings";

type RawBranch = { to: string; when: string };
type RawStep = { key: string; label: string; prompt: string; next: RawBranch[] };
type RawScript = { welcome: string; steps: RawStep[]; faqs: { question: string; answer: string }[]; endRules: string[] };
// A cleaned script has its steps written into `flow` (sanitizeAgentConfig); a raw one has only steps.
type Placed = { welcome: string; steps: { label: string; prompt: string }[]; flow?: string; faqs: { question: string; answer: string }[]; endRules: string[] };

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)) : [];

// "If they say yes" reads "If If they say yes" once compiled, so the leading word goes.
const LEADING_IF = /^(if|when|agar|अगर)\s+/i;
const WRAPPED_IN_QUOTES = /^["“'‘]([\s\S]*)["”'’]$/;
const short = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const EMOJI = /^[\p{Extended_Pictographic}️‍\s]+/u;

// "Step 2:", "स्टेप 2 –" or "2)" in front of a heading: the call flow numbers its steps itself.
const STEP_WORD = "(?:step|स्टेप|స్టెప్|ஸ்டெப்|படி)";
// A heading's number by another name, "Section 2 –" or "భాగం 2:", always with a mark after it.
const SECTION_WORD = "(?:section|part|stage|phase|सेक्शन|भाग|चरण|సెక్షన్|భాగం|దశ|செக்ஷன்|பகுதி|கட்டம்)";
// Of those, the ones the text points to a section with ("12వ సెక్షన్"): "Phase 2" or "Stage 3" in a
// line is as often a project's or a building's.
const PART_WORD = "(?:section|part|सेक्शन|भाग|సెక్షన్|భాగం|செக்ஷன்|பகுதி)";
// The number after it, as in "12వ సెక్షన్" or "4th step".
const ORDINAL = "(?:వ|-?வது|th|st|nd|rd)";
const STEP_NUMBER = new RegExp(`^(?:${STEP_WORD}\\s*\\d+\\s*[:.)\\-–—]?|${SECTION_WORD}\\s*\\d+\\s*[:.)\\-–—])\\s*`, "iu");
const LIST_NUMBER = /^\d{1,2}\s*[.):\-–—]\s+/u;
const STEP_HEADING = new RegExp(`^${STEP_WORD}\\s*(\\d{1,2})\\s*[:.)\\-–—]?\\s*(.*)$`, "iu");
const SECTION_HEADING = new RegExp(`^${SECTION_WORD}\\s*(\\d{1,2})\\s*[:.)\\-–—]\\s*(.*)$`, "iu");
// Not inside a word: "doorstep 24x7", or Tamil "வசதிப்படி 10" ("at 10, as suits you"), isn't a step.
const STEP_REFERENCE = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:(${STEP_WORD}|${PART_WORD})\\s*(\\d{1,2})(?!\\d)|(\\d{1,2})\\s*${ORDINAL}\\s*(${STEP_WORD}|${PART_WORD}))`,
  "giu"
);
const IS_STEP_WORD = new RegExp(`^${STEP_WORD}$`, "iu");
// "Step 2", "Section 1", "భాగం 3", "12వ సెక్షన్" or "Q1": a number naming a part of the script, not a fact in it.
const STEP_MENTION = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:${STEP_WORD}|${SECTION_WORD}|chapter|q|question|objection|tip|option|point|faq)\\s*\\*{0,2}\\s*\\d{1,2}(?!\\d)|\\d{1,2}\\s*${ORDINAL}\\s*(?:${STEP_WORD}|${SECTION_WORD}))`,
  "giu"
);
// WhatsApp's 1️⃣ 2️⃣ 3️⃣ in front of a section.
const KEYCAP = /\d️?⃣/gu;

// A placeholder written some other way than {{name}}, which nothing fills on a call: {car_model},
// <name>, {{Lead Name}}, [Customer Name], [ग्राहक का नाम]. Words in square brackets are as often a
// stage direction, like [Pause], [smile] or [Mention the price], so they count only when they name a
// value, the person alone ([Customer]) or something of yours ([Your Clinic]), and don't start with
// what to do.
const VALUE_WORDS = new Set([
  ...["name", "date", "time", "day", "slot", "amount", "price", "budget", "number", "phone", "city", "area", "location", "address", "model", "product", "course", "service", "treatment"],
  ...["company", "business", "brand", "branch"],
  // Romanised Hindi, Telugu and Tamil, as in [customer ka naam] or [peru].
  ...["naam", "nam", "tareekh", "tarikh", "samay", "din", "shahar", "pata", "peru", "tedi", "samayam", "ooru", "neram"],
  ...["नाम", "तारीख", "तारीख़", "तिथि", "समय", "दिन", "शहर", "पता", "बजट", "कीमत", "क़ीमत", "नंबर"],
  ...["పేరు", "తేదీ", "సమయం", "రోజు", "ఊరు", "చిరునామా", "బడ్జెట్", "నంబర్"],
  ...["பெயர்", "தேதி", "நேரம்", "நாள்", "ஊர்", "முகவரி"],
]);
const PERSON_WORDS = new Set(["customer", "client", "lead", "caller", "agent", "ग्राहक", "కస్టమర్", "வாடிக்கையாளர்"]);
const OTHER_PLACEHOLDER = new RegExp(
  [
    // A {{name}} the compile check can read is left to it.
    String.raw`\{\{(?!\s*[A-Za-z_][A-Za-z0-9_]*\s*\}\})[^{}\n]{1,40}\}\}`,
    String.raw`(?<!\{)\{\s*[\p{L}_][\p{L}\p{M}\p{N}_ .'’-]{0,30}\}(?!\})`,
    String.raw`<[\p{L}_][\p{L}\p{M}\p{N}_ '’]{1,30}>`,
  ].join("|"),
  "gu"
);
// Not a Markdown link, "[text](url)".
const BRACKETED = /\[([^[\]\n]{1,40})\](?!\()/gu;
const ANY_PLACEHOLDER = /\{\{[^{}\n]*\}\}|\{[^{}\n]*\}|\[[^[\]\n]*\]|<[^<>\n]*>/gu;

const DIRECTION = /^(?:ask|mention|confirm|check|note|share|tell|say|pause|wait|smile|repeat|offer|explain|listen|read|show|send)\b/i;

function namesValue(inner: string): boolean {
  if (DIRECTION.test(inner.trim())) return false;
  // [Product/Service] and [Date & Time] are a value whichever half is read.
  const words = inner.toLowerCase().split(/[\s_'’./&-]+/u).filter(Boolean);
  if (words.length <= 4 && words.some((w) => VALUE_WORDS.has(w))) return true;
  if (PERSON_WORDS.has(words[0]) && (words.length === 1 || (words.length === 2 && words[1] === "s"))) return true;
  return ["your", "our", "my"].includes(words[0]) && words.length >= 2 && words.length <= 3;
}

function placeholdersIn(text: string): string[] {
  return [
    ...[...text.matchAll(OTHER_PLACEHOLDER)].map((m) => m[0]),
    ...[...text.matchAll(BRACKETED)].filter((m) => namesValue(m[1])).map((m) => m[0]),
  ];
}

const withoutPlaceholders = (s: string) => s.replace(ANY_PLACEHOLDER, " ");

/** Text as words only, to find a passage whatever its marks, spacing or case. */
// The emoji style mark of "☀️" counts as a mark (\p{M}), but isn't part of a word.
const plain = (s: string) => s.toLowerCase().replace(/[︀-️]/gu, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const wordsOf = (s: string) => plain(s).split(" ").filter((w) => w.length > 1);
const SENTENCE_END = /(?<=[.?!।|])\s+/u;

// Where a part of a line was cut out of it.
const CUT = "⁣";

/** `text` with `part` (as plain words) cut out of it, and CUT in its place. */
function cutOut(text: string, part: string): string {
  const words = part.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words.join("[^\\p{L}\\p{M}\\p{N}]+")}(?![\\p{L}\\p{M}\\p{N}])`, "iu"), CUT);
}

function occurrences(text: string, part: string): number {
  let n = 0;
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + part.length)) n++;
  return n;
}

/** Quote marks around the whole of `s` come off, unless it has quotes inside too ("Yes." or "No."). */
function unquote(s: string): string {
  const inner = s.match(WRAPPED_IN_QUOTES)?.[1];
  return inner !== undefined && !/["“”]/.test(inner) ? inner.trim() : s;
}

// Bold marks and a quote block's ">" are formatting, which the agent would read out as text. A ">"
// before an amount ("> 50 lakh"), or beside a "<" line, means more than.
function unmark(s: string): string {
  const text = s.replace(/\*\*(?=\S)([^*\n]+?)\*\*/gu, "$1");
  return /^<[^\S\n]*[\d₹]/mu.test(text) ? text : text.replace(/^>[^\S\n]+(?![\d₹]|rs\.?\s?\d)/gimu, "");
}

/** A label cut before a quote it runs into, as a list item's first words can ("Last mein bolo "Thank"). */
function cleanLabel(label: string): string {
  const own = withoutNumber(label);
  const quote = own.search(/["“”]/);
  const before = quote > 0 ? own.slice(0, quote).replace(/[\s,;:–—-]+$/u, "") : own;
  return before.split(/\s+/).length >= 2 ? before : own;
}

// A rule that says when on its own, or says to end the call itself ("\b" doesn't work after Hindi or Telugu letters).
const SAYS_WHEN = /^(if|when|once|after|as soon as|agar|jab|अगर|जब|ఒకవేళ)(?=\s|,)/iu;
const ENDS = /\b(end|cut|close)\s+the\s+call\b|call\s+(cut|khatam|band)|ముగించ|முடி|समाप्त|खत्म|ख़त्म/iu;
// What to do before ending beyond the built-in rule's thanks: say sorry, or words of its own to say.
const ADDS_FIRST = /sorry|apolog|maaf|माफ़|माफी|माफ़ी|क्षमा|క్షమాపణ|క్షమించ|மன்னி|["“][^"”]{6,}["”]/iu;
// The words of a rule that says no more than the built-in end rule: thank them and end the call
// when the caller says bye, is done, or asks not to be called again.
const BUILT_IN_WORDS = new Set([
  ...["if", "when", "once", "after", "as", "soon", "the", "they", "he", "she", "customer", "caller", "person", "lead", "client", "say", "says", "said", "bye", "goodbye", "alvida", "ask", "asks", "asked"],
  ...["us", "you", "not", "to", "be", "called", "call", "calling", "again", "stop", "end", "cut", "close", "hang", "up", "thank", "thanks", "them", "politely", "and", "then", "just", "wants", "want"],
  ...["done", "is", "are", "has", "have", "what", "need", "needs", "finished"],
  ...["agar", "jab", "tab", "bole", "bolen", "kahe", "kahen", "karo", "kar", "do", "dena", "khatam", "band", "aur", "phir", "bolke", "bolkar", "dhanyavaad", "dhanyawad", "shukriya", "mat", "karna", "dobara"],
  ...["अगर", "जब", "तब", "तो", "ग्राहक", "कस्टमर", "बाय", "बोले", "बोलें", "कहे", "कहें", "कॉल", "खत्म", "ख़त्म", "समाप्त", "करें", "कर", "दें", "और", "धन्यवाद", "कहकर", "बोलकर", "फिर", "दोबारा", "मत"],
  ...["ఒకవేళ", "కస్టమర్", "బై", "చెబితే", "అంటే", "చెప్పి", "కాల్", "ముగించండి", "ముగించాలి", "కట్", "చేయండి", "ధన్యవాదాలు", "మళ్ళీ", "చేయొద్దు", "వాళ్ళు"],
  ...["வாடிக்கையாளர்", "பை", "சொன்னால்", "சொல்லி", "கால்", "ஐ", "முடிச்சிடுங்க", "முடிக்கவும்", "முடியுங்கள்", "நன்றி", "மீண்டும்"],
]);
// The opening itself, not a case: "When the call connects, say:".
const CONNECTS = /connect|pick|answer|start|begin|open|greet|uthay|उठा|lift|ఎత్తి|எடுத்|కనెక్ట్|कनेक्ट/iu;
// A label over the opening line: "Opening line (say this first):".
const OPENING_LABEL = /^(?:opening|opens with|greeting|intro|first line|start|ఓపెనింగ్|ओपनिंग|शुरुआत|अभिवादन|அறிமுகம்)/iu;
// A heading over the owner's end rules: "When to end the call:", "Call cut karo agar:", "కాల్ ఎప్పుడు ముగించాలి:".
const END_HEADING = /\b(?:end|ending|cut)\b.*\bcall\b|\bcall\s*(?:end|cut|khatam|band)|ముగించ|முடி|समाप्त|खत्म|ख़त्म/iu;

/** Whether `rule` says nothing the built-in end rule doesn't: "End the call when they say bye". */
function onlyBuiltIn(rule: string): boolean {
  return ENDS.test(rule) && !ADDS_FIRST.test(rule) && wordsOf(rule).every((w) => BUILT_IN_WORDS.has(w));
}

/**
 * The lead-in of the list `rule` is an item of, like "Call cut karo agar:", or "" when the rule
 * isn't a list item under one.
 */
function leadIn(rule: string, pasted: string): string {
  const at = rule.length >= 8 ? pasted.indexOf(rule) : -1;
  if (at < 0) return "";
  const [own, ...above] = pasted.slice(0, at).split("\n").reverse();
  const item = /^\s*(?:[-•]|\*(?=\s)|\d{1,2}[.)])?\s*$/u;
  if (!item.test(own)) return "";
  for (const line of above) {
    if (!line.trim() || /^\s*(?:[-•]|\*\s|\d{1,2}[.)])\s*\S/u.test(line)) continue;
    const text = line.replace(/[*_#]/g, "").trim();
    return /[:：]$/.test(text) ? text : "";
  }
  return "";
}

const withoutNumber = (label: string) => label.replace(EMOJI, "").replace(STEP_NUMBER, "").replace(LIST_NUMBER, "").trim() || label;

/** A pasted line as a heading or question: without list marks, numbers, "Q:" labels, bold or quotes. */
function bare(line: string): string {
  const text = withoutNumber(line.replace(/^[\s#>*•-]+/u, "").replace(/^(?:Q|Customer|Caller|ప్ర|प्र)\s*[:：.]\s*/iu, ""));
  return unquote(text.replace(/[*_]+/g, "").replace(/[\s:：]+$/u, "").trim());
}

/**
 * A step label and a pasted heading the same, also when the label is the first words of a heading
 * too long to be a label as it is: "Booking" isn't the step "Booking confirmation".
 */
function sameHeading(label: string, heading: string): boolean {
  const [l, h] = [plain(label), plain(heading)];
  if (!l || l === h) return !!l;
  const long = h.split(" ").length > 6 || heading.length > LIMITS.stepLabel;
  return long && l.length >= 3 && h.startsWith(`${l} `);
}

const LIST_ITEM = /^(?:[-•]|\*\s|\d{1,2}[.)])/u;
// A whole bold line, "**…**" or WhatsApp's "*…*", but not an aside like "*(pause)*".
const BOLD_LINE = /^\*{1,2}(?![\s(])[^*\n]+\*{1,2}[:：]?(?:\s*\p{Extended_Pictographic}️?)*$/u;

/** A pasted line as a heading ("## …", a bold line, "Step 2: …", a short numbered or "…:" line), or null. */
function headingOf(line: string): { text: string; numbered: boolean } | null {
  const own = line.trim();
  if (!own) return null;
  const words = own.split(/\s+/).length;
  const ends = /[.?!।|]["”'’]?\**$/u.test(own);
  const marked = /^#/.test(own) || BOLD_LINE.test(own);
  const inner = own.replace(/^[\s#>*•-]+/u, "").replace(EMOJI, "");
  if (STEP_HEADING.test(inner) || (SECTION_HEADING.test(inner) && (marked || !ends))) return { text: bare(own), numbered: true };
  // "### 5. Objection Handling" is numbered as "5. Objection Handling" is.
  if (LIST_NUMBER.test(marked ? inner : own) && (marked || (words <= 7 && !ends))) return { text: bare(own), numbered: true };
  if (marked || (words <= 6 && /[:：]\**$/u.test(own) && !LIST_ITEM.test(own))) return { text: bare(own), numbered: false };
  return null;
}

// "Agent:", "Ask:" or "Tell them:" over a line is inside a section, not its heading.
const LEAD_IN = /^(?:agent|caller|customer|you|ask|say|tell|tell them|note|q|a|ప్ర|జ|प्र|उ|bolo|poocho|पूछें|बोलें|అడగండి|చెప్పండి)$/iu;

/** The heading of the section pasted line `at` is in, and the line it's on, past lead-ins and lines `skip` says aren't one. */
function headingAbove(
  lines: string[],
  at: number,
  skip: (text: string) => boolean = () => false
): { text: string; numbered: boolean; line: number } | null {
  for (let i = at - 1; i >= Math.max(0, at - 40); i--) {
    const heading = headingOf(lines[i]);
    if (heading && !LEAD_IN.test(heading.text) && !skip(heading.text)) return { ...heading, line: i };
  }
  return null;
}

/** Where pasted text has `line` (as words), or -1. */
function lineOf(lines: string[], line: string): number {
  const own = plain(line);
  return own.split(" ").length >= 3 ? lines.findIndex((l) => plain(l).includes(own)) : -1;
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** How many characters `a` and `b` differ by, or `k` + 1 when it's more than `k` (a band of the table, so long texts are quick). */
function slips(a: string, b: string, k: number): number {
  const big = k + 1;
  if (Math.abs(a.length - b.length) > k) return big;
  let prev = new Array<number>(b.length + 2).fill(big);
  let cur = new Array<number>(b.length + 2).fill(big);
  for (let j = 0; j <= Math.min(b.length, k); j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const from = Math.max(1, i - k);
    const to = Math.min(b.length, i + k);
    cur[from - 1] = from === 1 && i <= k ? i : big;
    let least = cur[from - 1];
    for (let j = from; j <= to; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), big);
      if (cur[j] < least) least = cur[j];
    }
    cur[to + 1] = big;
    if (least > k) return big;
    [prev, cur] = [cur, prev];
  }
  return Math.min(prev[b.length], big);
}

/** The owner's own spelling of a heading or question the AI copied with a slip of a letter or two. */
function ownLine(copy: string, pasted: string): string {
  if (copy.length < 6) return copy;
  let near = "";
  for (const line of pasted.split("\n")) {
    const own = bare(line);
    if (own === copy) return copy;
    if (!near && own && Math.abs(own.length - copy.length) <= 2 && distance(own, copy) <= 2) near = own;
  }
  return near || copy;
}

/**
 * The owner's own words for `copy`, when the AI's copy of a passage differs from the pasted text by
 * a slip of a few characters (a Telugu letter dropped, a line break joined). The passage is found by
 * its first and last words, and of those, the one nearest the copy: another rule can start and end
 * the same way. A copy changed on purpose, such as a placeholder written our way or formatting, a
 * "Q:" label or a blank taken out, differs by more or comes from text with those marks, and stays.
 * With `lines` false, line breaks in the pasted passage aren't brought back. The AI's copy has no
 * bold marks, so neither has the text it's looked for in. A passage that starts or ends inside a
 * quote gets that quote's other mark.
 */
export function ownWords(copy: string, pasted: string, lines = true): string {
  const source = unmark(pasted);
  if (copy.length < 40 || copy.includes("{{") || source.includes(copy)) return copy;
  const head = copy.slice(0, 20);
  const tail = copy.slice(-20);
  const most = Math.max(8, Math.ceil(copy.length / 100));
  let span = "";
  let from = -1;
  let nearest = most + 1;
  for (let start = source.indexOf(head), n = 0; start >= 0 && n < 50; start = source.indexOf(head, start + 1), n++) {
    const tailAt = source.indexOf(tail, start + head.length);
    if (tailAt < 0) break;
    const passage = source.slice(start, tailAt + tail.length);
    const off = Math.abs(passage.length - copy.length) > 3 ? most + 1 : slips(passage, copy, most);
    if (off < nearest) [span, from, nearest] = [passage, start, off];
  }
  if (!span || /[{}[\]<>*#_~]/.test(span)) return copy;
  const quotes = (s: string) => (s.match(/["“”]/g) ?? []).length;
  if (quotes(span) % 2 && quotes(span) !== quotes(copy)) {
    const before = source[from - 1] ?? "";
    const after = source[from + span.length] ?? "";
    if (/["“]/.test(before)) span = `${before}${span}`;
    else if (/["”]/.test(after)) span = `${span}${after}`;
    if (quotes(span) % 2) return copy;
  }
  if (!lines && span.includes("\n") && !copy.includes("\n")) return copy;
  // A capitalised blank (NAME, XYZ) the AI filled, or a speaker label it took off an inner line.
  if ((span.match(/[A-Z]{3,}/g) ?? []).some((word) => !copy.includes(word))) return copy;
  const label = /\n[^\S\n]*\p{L}{1,3}[^\S\n]*:/u;
  if (label.test(span) && !label.test(copy)) return copy;
  return span;
}

/**
 * `prompt` without the opening line the AI also wrote into it, without a "Say:" left on its own,
 * and without a heading like "Greeting:" left with nothing under it.
 */
function withoutOpeningLine(prompt: string, welcome: string): string {
  if (welcome.length < 12) return prompt;
  const at = prompt.indexOf(welcome);
  if (at < 0) return prompt;
  const lineStart = prompt.lastIndexOf("\n", at - 1) + 1;
  const lineEnd = prompt.indexOf("\n", at + welcome.length);
  const end = lineEnd < 0 ? prompt.length : lineEnd;
  const before = prompt.slice(lineStart, at).replace(/["“'‘]\s*$/, "").replace(/^[-*•\s]+/u, "").trim();
  // Inside a sentence ("Greet them and say …") or after a case ("If they ask who is calling:",
  // "Customer pooche kaun bol raha hai, to bolo:") the line is part of what to do, so it stays. It
  // goes after a label like "Say:" or "Opening line:", or after how the call starts.
  if (SAYS_WHEN.test(before) && !CONNECTS.test(before)) return prompt;
  const label = /^(\S+\s?){0,2}$/u.test(before.replace(/[:：*\s]+$/u, ""));
  if (!label && !(/[:：]\**$/u.test(before) && (CONNECTS.test(before) || OPENING_LABEL.test(before)))) return prompt;
  const after = prompt.slice(at + welcome.length, end).replace(/^\s*["”'’]/, "").replace(/^[\s,.;–—-]+/u, "");
  const line = /^[-*•\s]*(\S+\s?){0,2}:?$/u.test(after) ? "" : after;
  let from = lineStart;
  // A heading like "Greeting:" goes too when nothing else is under it, but not a case like "For new leads:".
  if (!line && lineStart > 0 && (end === prompt.length || /^\n[^\S\n]*(\n|$)/.test(prompt.slice(end)))) {
    const above = prompt.lastIndexOf("\n", lineStart - 2) + 1;
    const heading = prompt.slice(above, lineStart - 1);
    if (/^[-*•#\s]*[^\s:：]+(?:\s+[^\s:：]+){0,4}\s*[:：]\**\s*$/u.test(heading) && !SAYS_WHEN.test(heading.replace(/^[-*•#\s]+/u, ""))) from = above;
  }
  // A line taken out whole takes its line break with it.
  const rest = !line && prompt[end] === "\n" ? prompt.slice(end + 1) : prompt.slice(end);
  return `${prompt.slice(0, from)}${line}${rest}`.replace(/\n{3,}/g, "\n\n").trim();
}

// A word that joins on to what comes next, so a label can't end on it: "Pehle confirm karo ki".
const JOINING = new Set(["ki", "ke", "ka", "ko", "se", "mein", "me", "aur", "ya", "pe", "par", "the", "of", "to", "and", "or", "a", "an", "for", "with", "की", "के", "का", "को", "से", "में", "और", "या", "पर", "మరియు", "లేదా", "மற்றும்"]);

/**
 * The first four words of `text`'s first line, without list marks or punctuation at the end, cut
 * before a joining word that only a word or none follows ("Unko batao ki humare" is "Unko batao").
 */
function firstWords(text: string): string {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  const words = line.replace(/^[\s#>*•-]+/u, "").split(/\s+/).slice(0, 4);
  const join = words.findIndex((w, i) => i >= 2 && JOINING.has(plain(w)));
  return (join > 0 ? words.slice(0, join) : words).join(" ").replace(/[\s,;:.–—-]+$/u, "");
}

/** `label` cut to `max` characters at a word, without a dangling "and", "and every" or comma. */
function fitLabel(label: string, max: number): string {
  if (label.length <= max) return label;
  const space = label.slice(0, max + 1).lastIndexOf(" ");
  const cut = space > max / 2 ? label.slice(0, space) : label.slice(0, max);
  return cut
    .replace(/[\s,;:–—-]+$/u, "")
    .replace(/\s+(?:and|or|&)\s+(?:every|each|all|any|the|a|an|other|more|some|our|your|their|its)$/i, "")
    .replace(/\s+(and|or|the|of|to|&)$/i, "")
    .replace(/[\s,;:–—-]+$/u, "");
}

/** Numbered lines whose numbers no longer run 1, 2, 3, as when a tip between them was left out, become dashes. */
function relist(text: string): string {
  const numbers = [...text.matchAll(/^(\d{1,2})[.)]\s+/gmu)].map((m) => Number(m[1]));
  if (numbers.length !== 1 && numbers.every((n, i) => n === i + 1)) return text;
  return text.replace(/^\d{1,2}[.)]\s+/gmu, "- ");
}

/**
 * The owner's rules for the whole call with the heading put back over a list the AI copied without
 * it, like tips under "Tips for the Caller", so they don't read as part of the line above. Lines
 * that came out of a step's own section are returned too: they're no longer where the owner put them.
 * A section's closing line about all of it ("Through all of this, …") goes back to its step instead.
 */
function placeRules(
  rules: string,
  pasted: string,
  labels: string[]
): { rules: string; moved: { line: string; from: string }[]; back: { line: string; to: string }[] } {
  const lines = pasted.split("\n");
  // The script's title is the first heading; what's under it isn't a section of its own.
  const title = lines.findIndex((l) => headingOf(l));
  const out: string[] = [];
  const moved: { line: string; from: string }[] = [];
  const back: { line: string; to: string }[] = [];
  let last = "";
  for (const rule of rules.split("\n")) {
    const at = rule.trim() && !headingOf(rule) ? lineOf(lines, rule) : -1;
    const own = at < 0 ? null : headingOf(lines[at]);
    const heading = at < 0 || own ? null : headingAbove(lines, at);
    // A line with a label of its own, like "Objective: …", needs no heading over it.
    const labelled = /^[^:：\n]{1,30}[:：]\s+\S/u.test(rule.replace(/^[\s*]+/u, ""));
    const step = heading ? labels.find((l) => sameHeading(l, heading.text)) : undefined;
    const line = rule.replace(/^(?:[-•*]\s*|\d{1,2}[.)]\s+)/u, "");
    if (step !== undefined && WHOLE_SECTION.test(line.trim())) {
      back.push({ line: rule.trim(), to: step });
      continue;
    }
    if (heading && step !== undefined) moved.push({ line, from: heading.text });
    else if (heading && heading.text !== last && !labelled && heading.line !== title) {
      if (!out.some((o) => plain(o) === plain(heading.text))) {
        if (out.length && out[out.length - 1].trim()) out.push("");
        out.push(`${heading.text}:`);
      }
    }
    last = own ? own.text : (heading?.text ?? last);
    out.push(rule);
  }
  return { rules: out.join("\n"), moved, back };
}

const CUTS = [
  ["\n\n", "where a paragraph ends"],
  ["\n", "where a line ends"],
  [". ", "where a sentence ends"],
  ["? ", "where a sentence ends"],
  ["! ", "where a sentence ends"],
  ["। ", "where a sentence ends"],
  ["| ", "where a sentence ends"],
] as const;

/** Where to cut text that is too long: the last paragraph, line or sentence end before `max`. */
function cutAt(text: string, max: number): { at: number; where: string } {
  const window = text.slice(0, max);
  for (const [mark, where] of CUTS) {
    const at = window.lastIndexOf(mark);
    if (at > max / 2) return { at: at + mark.length, where };
  }
  const space = window.lastIndexOf(" ");
  return { at: space > max / 2 ? space + 1 : max, where: "between words" };
}

// A section's closing line about all of it ("Through all of this, ask one thing at a time…").
const WHOLE_SECTION = /^(?:through(?:out)?\b|all through|in all (?:of )?this|for all (?:of )?this|whatever (?:they|the customer)|at every (?:point|stage|step)|इन सब|पूरे समय|ఇవన్నీ|ఈ మొత్తం)/iu;

/** The case an end rule is about, without a lead-in like "End the call if" or "Call cut karo agar:". */
const ruleCase = (rule: string) =>
  rule.replace(/^[^:\n]{1,40}:\s*/u, "").replace(/^(?:end|cut|close|finish)\s+the\s+call\s+(?:if|when|once|after|as soon as)\s+/i, "");

/** Placeholders like {car_model} or [Date] still in the script, and where. */
export function leftoverPlaceholders(script: Placed): { token: string; where: string }[] {
  const places: [string, string][] = [
    ["the opening line", script.welcome],
    ...script.steps.map((s, i): [string, string] => [`step ${i + 1}, “${short(s.label, 40)}”`, s.prompt]),
    ...(script.flow ? [["the call flow", script.flow] as [string, string]] : []),
    ...script.faqs.map((f): [string, string] => [`the question “${short(f.question, 40)}”`, `${f.question}\n${f.answer}`]),
    ...script.endRules.map((r): [string, string] => ["an end rule", r]),
  ];
  const found = new Map<string, { token: string; where: string }>();
  for (const [where, text] of places) for (const token of placeholdersIn(text)) found.set(`${token} ${where}`, { token, where });
  return [...found.values()];
}

const SPEAKER = /^(agent|caller|customer|q|a|tip|note|ప్ర|జ|प्र|उ)$/;

/**
 * What the owner wrote that the script lost, for each pasted line the script uses: numbers missing
 * from the whole script (a fee, a batch time, a class), words of a sentence missing from the step
 * or opening line that holds most of it (Gemini can take out "this week" or "the date and time"
 * as if they were placeholders), and a whole sentence gone from a line the rest of which a step
 * kept. A sentence with a placeholder is reworded on purpose, so only its going whole counts, and
 * it's marked `placeholder`. What the AI says it left out, titles and headings, and list and step
 * numbers don't count; the rest of a line it left part of out does, however short. With the
 * built-in end rule on (`builtIn`), neither does a rule that says only what it does.
 */
export function lostWords(script: Placed, pasted: string, leftOut: string[] = [], builtIn = true): { line: string; words: string[]; placeholder?: true }[] {
  const spoken = [script.welcome, ...script.steps.map((s) => `${s.label}\n${s.prompt}`)];
  const units = [...spoken, ...script.faqs.map((f) => `${f.question}\n${f.answer}`), ...script.endRules];
  const all = units.join("\n");
  const everywhere = new Set(plain(all).split(" "));
  const inUnit = units.map((text) => new Set(plain(text).split(" ")));
  // Where a sentence went is told by its rarer words: "customer" and "andi" are in every step.
  const spread = new Map<string, number>();
  for (const set of inUnit) for (const w of set) spread.set(w, (spread.get(w) ?? 0) + 1);
  const holder = (own: string[]) => {
    const scores = inUnit.map((set) => own.reduce((sum, w) => sum + (set.has(w) ? 1 / (spread.get(w) ?? 1) : 0), 0));
    return scores.indexOf(Math.max(...scores));
  };
  const dropped = leftOut.map(plain).filter(Boolean);
  // A part the AI left out of a line, of three words or more, so it can't be found in a line by chance.
  const parts = dropped.filter((d) => d.split(" ").length >= 3);
  const lost: { line: string; words: string[]; placeholder?: true }[] = [];
  // The script runs from the first line it copied to the last; an AI chat's words around it don't
  // count. A line is copied when most of its words are in the script, or a sentence of it is word
  // for word, as with an opening line that lost a sentence. Placeholders don't count: the script
  // has {{lead_name}} where the paste had [Customer Name].
  const said = ` ${plain(withoutPlaceholders(all))} `;
  const lines = pasted.split("\n").map((l) => l.trim());
  const copied = lines.map((l) => {
    const own = plain(l).split(" ").filter(Boolean);
    if (own.length < 4) return false;
    return (
      own.filter((w) => everywhere.has(w)).length >= own.length * 0.8 ||
      l.split(SENTENCE_END).some((s) => wordsOf(withoutPlaceholders(s)).length >= 4 && said.includes(` ${plain(withoutPlaceholders(s))} `))
    );
  });
  for (const line of lines.slice(copied.indexOf(true), copied.lastIndexOf(true) + 1)) {
    const own = plain(line).split(" ").filter(Boolean);
    if (own.length < 4 || dropped.some((d) => d.includes(plain(line)))) continue;
    // What the AI says it left out is cut out of the line, so the rest is checked as it is.
    const cut = parts.reduce((text, part) => cutOut(text, part), line);
    const partly = cut !== line;
    if (!partly && own.filter((w) => everywhere.has(w)).length < own.length * 0.5) continue;

    const text = cut.replace(/^[\s#>*•-]*\d{1,2}\s*[.)]\s+/u, "").replace(KEYCAP, " ").replace(STEP_MENTION, " ").replaceAll(CUT, " ");
    // Whole numbers only: the 9 of "9 am" isn't in "₹2,999".
    const missing = [...new Set(text.match(/\d[\d,.:]*\d(?:st|nd|rd|th)?|\d(?:st|nd|rd|th)?/g) ?? [])].filter(
      (n) => !new RegExp(`(?<![\\d,.:])${n.replaceAll(".", "\\.")}(?!\\d)`).test(all)
    );
    const reworded: string[] = [];

    // A title, heading or app hint has no full stop and isn't a list item. Each sentence is checked
    // against the part of the script holding most of it, as one can go to another step whole. A
    // question or end rule is reshaped on purpose, so only a sentence in a step or the opening line is.
    const prose = LIST_ITEM.test(line) || /[.?!।|"”'’]\**$/u.test(line);
    if (prose && !/^#/.test(line) && !/[:：]\**$/u.test(line)) {
      const body = cut.replace(/^(?:[-•*>\s]|\d{1,2}[.)])+/u, "").replace(KEYCAP, "").replace(/^[^:"“]{1,25}:\s+/u, "");
      // A sentence the AI left part of out is a clause: the rest of it counts whatever its length.
      const sentences = body
        .split(SENTENCE_END)
        .map((s) => (s.includes(CUT) ? { clause: true, text: s.replaceAll(CUT, " ").replace(/\s{2,}/g, " ").replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/gu, "") } : { clause: false, text: s }))
        .filter((s) => wordsOf(s.text).length && !dropped.some((d) => d.includes(plain(s.text))));
      // "12వ సెక్షన్" is renumbered when the steps move, so it isn't a word to find, but it still
      // makes "If YES → go to Step 5" a sentence worth checking.
      const words = sentences.map((s) => wordsOf(withoutPlaceholders(s.text).replace(STEP_MENTION, " ")).filter((w) => !SPEAKER.test(w)));
      const mentions = sentences.map((s) => s.text.match(STEP_MENTION)?.length ?? 0);
      const home = holder(words.flat());
      sentences.forEach(({ text: sentence, clause }, i) => {
        const placeholder = /[{[<]/.test(sentence);
        const own = words[i];
        // A rule that says only what the built-in end rule does is the built-in rule's to keep.
        if (own.length + mentions[i] < (clause ? 2 : placeholder ? 3 : 5) || (builtIn && onlyBuiltIn(sentence))) return;
        const best = holder(own);
        const hits = own.filter((w) => inUnit[best].has(w)).length;
        if (hits < own.length * 0.5) {
          // Gone whole from a line the rest of which a step or the opening line kept, or the AI left out on purpose.
          const rest = words.filter((_, j) => j !== i).flat();
          const restKept = rest.length >= 3 && rest.filter((w) => inUnit[home].has(w)).length >= rest.length * 0.7;
          if ((home < spoken.length && restKept) || clause) (placeholder ? reworded : missing).push(sentence.trim());
          return;
        }
        if (placeholder || best >= spoken.length) return;
        const gone = new Set(own.filter((w) => !inUnit[best].has(w) && !/^\d+$/.test(w)));
        // Shown as the owner wrote them, not as the bare words they were matched by.
        for (const token of sentence.split(/\s+/)) {
          if (plain(token).split(" ").some((w) => gone.has(w))) missing.push(token.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""));
        }
      });
    }
    // A number or word inside a sentence that went whole is told once, with the sentence.
    const words = [...new Set(missing)];
    if (words.length) lost.push({ line, words: words.filter((w) => !words.some((o) => o !== w && o.includes(" ") && o.includes(w))) });
    if (reworded.length) lost.push({ line, words: reworded, placeholder: true });
  }
  return lost;
}

/**
 * End rules of the pasted text the script lost: in no end rule, nor word for word in a step or
 * question, and not left out on purpose. They're looked for in the lists and paragraphs the AI's
 * end rules came from, or under a heading like "Call cut karo agar:" when it kept none. With the
 * built-in end rule on (`builtIn`), a rule that says only what it does isn't lost, and comes back
 * as `covered`.
 */
function lostEndRules(script: RawScript, pasted: string, leftOut: string[], builtIn: boolean): { lost: string[]; covered: string[] } {
  const lines = pasted.split("\n");
  const asRules = script.endRules.map((r) => new Set(plain(r).split(" ")));
  // Words most rules have, like "call" and "customer", don't tell which rule a sentence is.
  const spread = new Map<string, number>();
  for (const set of asRules) for (const w of set) spread.set(w, (spread.get(w) ?? 0) + 1);
  const isRule = (own: string[]) => {
    const telling = own.filter((w) => (spread.get(w) ?? 0) < Math.max(2, asRules.length / 2));
    const words = telling.length ? telling : own;
    return asRules.some((set) => words.filter((w) => set.has(w)).length >= words.length * 0.75);
  };
  const elsewhere = plain([script.welcome, ...script.steps.map((s) => s.prompt), ...script.faqs.map((f) => `${f.question} ${f.answer}`)].join(" | "));
  // A list or paragraph ends at a blank line or a heading, also a bold one with no colon (*Step 2 – Fees*),
  // but not at the next item of a numbered list of rules ("2. wrong number ho").
  const inBlock = (line: string, numbered: boolean) => {
    const own = line.trim();
    return !!own && !own.startsWith("#") && !/[:：]\**$/u.test(own) && (!headingOf(own) || (numbered && LIST_NUMBER.test(own)));
  };
  const from = new Set<number>();
  for (const rule of script.endRules) {
    const own = wordsOf(ruleCase(rule));
    let at = -1;
    let most = 0;
    lines.forEach((line, i) => {
      const set = new Set(plain(line).split(" "));
      const n = own.filter((w) => set.has(w)).length;
      if (n > most) [at, most] = [i, n];
    });
    // A rule matching a line a step kept came from that step, not from a list of end rules.
    if (at < 0 || most < own.length * 0.7 || elsewhere.includes(plain(lines[at]))) continue;
    const numbered = LIST_NUMBER.test(lines[at].trim());
    for (let i = at; i >= 0 && inBlock(lines[i], numbered); i--) from.add(i);
    for (let i = at + 1; i < lines.length && inBlock(lines[i], numbered); i++) from.add(i);
  }
  if (!script.endRules.length) {
    lines.forEach((line, i) => {
      const heading = headingOf(line);
      if (!heading || !END_HEADING.test(heading.text)) return;
      let at = i + 1;
      while (at < lines.length && !lines[at].trim()) at++;
      const numbered = LIST_NUMBER.test(lines[at]?.trim() ?? "");
      for (; at < lines.length && inBlock(lines[at], numbered); at++) from.add(at);
    });
  }
  const dropped = leftOut.map(plain).filter(Boolean);
  const lost: string[] = [];
  const covered: string[] = [];
  for (const i of [...from].sort((a, b) => a - b)) {
    const line = lines[i].trim();
    const item = LIST_ITEM.test(line);
    for (const sentence of line.replace(/^(?:[-•]|\*(?=\s)|\d{1,2}[.)](?=\s))\s*/u, "").split(SENTENCE_END)) {
      const own = wordsOf(sentence);
      const text = plain(sentence);
      // A placeholder in it is the AI's to write our way, as in a step's own line.
      if (own.length < 3 || !(item || ENDS.test(sentence)) || /[{[<]/.test(sentence)) continue;
      if (dropped.some((d) => d.includes(text) || text.includes(d))) continue;
      // A step's line under a label like "Agent:", which the AI rightly took off.
      if (elsewhere.includes(text) || elsewhere.includes(plain(sentence.replace(/^[^:"“]{1,25}:\s+/u, "")))) continue;
      if (isRule(own)) continue;
      if (builtIn && onlyBuiltIn(sentence)) covered.push(sentence.trim());
      else lost.push(sentence.trim());
    }
  }
  return { lost, covered };
}

/**
 * Whether `text` (as plain words) keeps `line`: word for word, or but for a placeholder taken out,
 * with what's either side of it still there.
 */
function keeps(text: string, line: string): boolean {
  if (text.includes(plain(line))) return true;
  const parts = line.split(ANY_PLACEHOLDER);
  const sides = parts.map(plain).filter((s) => s.split(" ").length >= 4);
  return parts.length > 1 && sides.length > 0 && sides.every((s) => text.includes(s));
}

const NEW_WORDING = /(?:now says|now reads|now asks|reads|becomes|reworded (?:it )?to|changed (?:it )?to|is now)\s*[:,]?\s*["“]([^"”]+)["”]/giu;

/**
 * The AI's notes that can be trusted. One naming a placeholder the paste doesn't have ("Took out
 * [Saturday]"), or quoting new wording the script doesn't have, is wrong. One that says it took or
 * left something out without naming a placeholder can't be checked, and the code's own notes on
 * what was left out and what was lost cover it.
 */
export function checkedNotes(notes: string[], pasted: string, script?: Placed): string[] {
  const filled = new Set(PICKER_VARIABLES.map((v) => `{{${v.name}}}`));
  const said = script ? plain([script.welcome, ...script.steps.map((s) => s.prompt), ...script.faqs.flatMap((f) => [f.question, f.answer]), ...script.endRules].join("\n")) : "";
  return notes.filter((note) => {
    // The model repeating its own instructions ("Only generate a valid, parseable JSON…") isn't about the owner's text.
    if (/\bjson\b/i.test(note) && !/\bjson\b/i.test(pasted)) return false;
    const named = (note.match(/\{\{[^{}]+\}\}|\{[^{}]+\}|\[[^[\]]+\]|<[^<>]+>/g) ?? []).filter((p) => !filled.has(p.replace(/\s+/g, "")));
    if (named.some((p) => !pasted.includes(p))) return false;
    if (script && [...note.matchAll(NEW_WORDING)].some(([, quote]) => plain(quote) && !said.includes(plain(quote)))) return false;
    // About its own earlier answer ("Put the transfer section back into its step"), which the owner never saw.
    if (/^(put|moved|brought|added)\b[^.]*\bback\b|^(restored|reinstated|re-?added)\b/i.test(note.trim())) return false;
    return named.length > 0 || !/^(took out|left out|removed|dropped|deleted)\b/i.test(note.trim());
  });
}

/** Questions the AI wrote itself: ones not in the pasted text, whatever their marks, case or placeholders. */
export function madeUpQuestions(script: Placed, pasted: string): string[] {
  const own = plain(withoutPlaceholders(pasted));
  return script.faqs
    .map((f) => f.question)
    .filter((q) => {
      const parts = q.split(ANY_PLACEHOLDER).map(plain).filter(Boolean);
      return parts.length > 0 && parts.some((part) => !own.includes(part));
    });
}

// The words of a question that is only a case, like "If they ask", which says nothing the caller asks.
const ONLY_A_CASE = new Set(
  [
    ...["if", "when", "agar", "jab", "they", "he", "she", "the", "caller", "customer", "woh", "wo", "ask", "asks", "say", "says", "puche", "poochhe", "bole", "bolen", "this", "that", "about", "it", "so"],
    ...["अगर", "जब", "वो", "वह", "ग्राहक", "पूछें", "पूछे", "बोलें", "बोले", "कहें", "कहे"],
    ...["ఒకవేళ", "వాళ్ళు", "కస్టమర్", "అడిగితే", "అంటే", "చెబితే", "கேட்டால்", "சொன்னால்", "வாடிக்கையாளர்"],
  ]
);

/** Questions that are only a case ("If they ask"), from an "If they ask, …" line taken out of its step. */
export function bareQuestions(script: Placed): string[] {
  return script.faqs.map((f) => f.question).filter((q) => {
    const own = plain(q).split(" ").filter(Boolean);
    return own.length > 0 && own.every((w) => ONLY_A_CASE.has(w));
  });
}

const SCRIPT_WORDS = new Set([
  ...["script", "scripts", "call", "calls", "calling", "caller", "telecaller", "callback", "follow", "up", "followup", "reminder", "template", "sales", "outbound", "inbound", "version", "draft", "flow", "guide", "voice", "agent", "ai", "whatsapp", "chatgpt"],
  ...["lead", "leads", "enquiry", "enquiries", "inquiry", "new", "existing", "లీడ్స్", "లీడ్", "लीड्स", "लीड", "லீட்ஸ்", "லீட்"],
  ...["english", "hindi", "telugu", "tamil", "hinglish", "for", "the", "and", "of", "a", "an", "to", "with", "by", "in", "स्क्रिप्ट", "कॉल", "స్క్రిప్ట్", "కాల్", "ஸ்கிரிப்ட்", "கால்"],
]);

// What a WhatsApp chat export puts in front of a message: "[24/10/26, 7:42 PM] Rakesh Sir: ".
const WHATSAPP = /^\[[\d/.,: ]+(?:[AP]M)?\]\s*[^:\n]{1,40}:\s*/iu;

/**
 * The script's title line, as pasted, and what follows its dash, which names the business and often
 * its city ("Solar Rooftop Call Script – SunRise Solar, Vijayawada"). A note like "(v3, updated by
 * Ramesh)" isn't part of that. Of the first lines that look like a title, one that names something.
 */
function titleOf(pasted: string): { line: string; named: string } | null {
  const lines = pasted
    .split("\n")
    .map((l) => l.trim().replace(WHATSAPP, ""))
    .filter(Boolean)
    .slice(0, 6);
  const titles = lines.filter(
    (l, i) =>
      /^#+\s/.test(l) ||
      /^\*{1,2}[^*]+\*{1,2}(?:\s*\p{Extended_Pictographic})*$/u.test(l) ||
      (!/[.?!।:：]$/u.test(l) && (/script|स्क्रिप्ट|స్క్రిప్ట్|ஸ்கிரிப்ட்/iu.test(l) || (i === 0 && /\s[–—|-]\s/u.test(l)) || (/\p{Lu}{2}/u.test(l) && !/\p{Ll}/u.test(l))))
  );
  const named = titles.map((line) => ({
    line,
    named: bare(line)
      .replace(/\([^)]*(?:\bv\d|version|updated|\bby\b|\d{1,2}[/.-]\d{1,2})[^)]*\)/giu, "")
      .split(/\s[–—|-]\s|[:：]\s/u)
      .slice(1)
      .join(", ")
      .trim(),
  }));
  return named.find((t) => t.named) ?? (named[0] ? { line: named[0].line, named: "" } : null);
}

/**
 * Words of the script's title line that the script has nowhere, with the title. A title of words
 * the script never uses describes the script; up to three, or the places in a list after a comma
 * ("…, Banjara Hills, Hyderabad, Telangana"), are facts it left out.
 */
function titleFacts(script: RawScript, pasted: string, business: string): { title: string; words: string[] } | null {
  // The business's name counts as said: the script may have it as {{business_name}}.
  const said = new Set(plain([business, script.welcome, ...script.steps.flatMap((s) => [s.label, s.prompt]), ...script.faqs.flatMap((f) => [f.question, f.answer]), ...script.endRules].join("\n")).split(" "));
  const title = titleOf(pasted);
  if (!title?.named) return null;
  const unsaid = (w: string) => w.length > 2 && plain(w).split(" ").some((part) => !said.has(part) && !SCRIPT_WORDS.has(part));
  const wordsIn = (text: string) => text.split(/[\s,–—|:/()]+/u).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""));
  const words = [...new Set(wordsIn(title.named).filter(unsaid))];
  if (words.length && words.length <= 3) return { title: bare(title.line), words };
  const places = title.named
    .split(",")
    .slice(1)
    .map((part) => part.trim())
    .filter((part) => part && wordsIn(part).every((w) => !w || /^\p{Lu}/u.test(w)) && wordsIn(part).some(unsaid));
  return places.length && places.length <= 4 ? { title: bare(title.line), words: places } : null;
}

function readScript(answer: Record<string, unknown>, pasted: string) {
  const script = (answer.script && typeof answer.script === "object" ? answer.script : {}) as Record<string, unknown>;
  // Gemini sometimes writes a Hindi full stop (।) as a Chinese one (。).
  const danda = pasted.includes("।") && !pasted.includes("。");
  const read = (value: unknown) => unmark(danda ? str(value).replaceAll("。", "।") : str(value));
  return {
    script: {
      welcome: unquote(read(script.welcome)),
      steps: list(script.steps).map((s) => ({
        key: str(s.key),
        label: cleanLabel(read(s.label)),
        prompt: read(s.prompt),
        next: list(s.next).map((b) => ({ to: str(b.to), when: read(b.when).replace(LEADING_IF, "") })),
      })),
      // The compiled prompt puts its own quote marks around a question.
      faqs: list(script.faqs).map((f) => ({ question: unquote(read(f.question)), answer: unquote(read(f.answer)) })),
      endRules: Array.isArray(script.endRules) ? script.endRules.map(read).filter(Boolean) : [],
    } satisfies RawScript,
    callRules: read(script.callRules),
    leftOut: list(answer.leftOut).map((l) => ({ line: str(l.line), why: str(l.why) })).filter((l) => l.line),
    // A note can run on past the end of the answer ("…వస్తారు."]}```[instruction: …"), so it ends
    // there, and the quotes inside a quote can come escaped (say \"Take care\").
    notes: (Array.isArray(answer.notes) ? answer.notes : [])
      .filter((n): n is string => typeof n === "string")
      .map((n) => n.split(/\]\s*\}|```/u)[0].replace(/\\(?=["“”'])/gu, "").trim())
      .filter(Boolean),
  };
}

/** `note` cut to `max` characters at a word. */
function clip(note: string, max: number): string {
  if (note.length <= max) return note;
  const space = note.lastIndexOf(" ", max - 1);
  return `${note.slice(0, space > max / 2 ? space : max - 1).replace(/[\s,;:–—-]+$/u, "")}…`;
}

/**
 * `prompt` with the quote marks the AI took off a line put back: the owner's quotes set the words
 * to say apart from what to do around them.
 */
function quotesBack(prompt: string, pasted: string): string {
  const source = unmark(pasted);
  return prompt
    .split("\n")
    .map((line) => {
      const [, mark, text] = line.match(/^(\s*(?:[-•]\s+|\d{1,2}[.)]\s+)?)(.*)$/u) ?? ["", "", line];
      if (text.length < 20 || /["“”]/.test(text)) return line;
      const quoted = [`"${text}"`, `“${text}”`].find((q) => source.includes(q));
      return quoted ? `${mark}${quoted}` : line;
    })
    .join("\n");
}

/**
 * The AI's rules for the whole call without what isn't one: a label it put in front of the owner's
 * line ("Goal: …" for "…"), a piece of the opening line, a line a step has as well, and the
 * script's title and the line under it saying what the script is for. A title that names something
 * the script says nowhere else stays, and its words come back in `title`.
 */
function ownRules(copied: string, pasted: string, script: RawScript, business: string): { rules: string; title: { title: string; words: string[] } | null } {
  const inPaste = plain(pasted);
  // The script may have the business's name as {{business_name}} where the paste has it.
  const withName = (text: string) => plain(business ? text.replaceAll("{{business_name}}", business) : text);
  const welcome = withName(script.welcome);
  const inSteps = withName(script.steps.map((s) => s.prompt).join("\n"));
  const title = titleOf(pasted);
  const facts = titleFacts(script, pasted, business);
  const lines = pasted.split("\n").map((l) => l.trim().replace(WHATSAPP, "")).filter(Boolean);
  const below = title ? (lines[lines.indexOf(title.line) + 1] ?? "") : "";
  const subtitle = /script|स्क्रिप्ट|స్క్రిప్ట్|ஸ்கிரிப்ட்/iu.test(below) && !/[.?!।:：]/u.test(below) ? plain(below) : "";
  let titled = false;
  // null where a line was taken out.
  const out: (string | null)[] = [];
  for (const copy of copied.split("\n")) {
    const labelled = copy.match(/^([^:：\n]{1,30})[:：]\s+(\S.*)$/u);
    const line = labelled && !inPaste.includes(plain(copy)) && inPaste.includes(plain(labelled[2])) ? labelled[2] : copy;
    const own = plain(line);
    const words = own.split(" ").length;
    const untitled = !!title && own === plain(bare(title.line)) && !facts;
    if (untitled || (own && ((words >= 2 && welcome.includes(own)) || (words >= 3 && inSteps.includes(own)) || own === subtitle))) {
      out.push(null);
      continue;
    }
    if (title && own === plain(bare(title.line))) titled = true;
    out.push(line);
  }
  // A label like "Greeting:" goes too when every line under it went.
  const isLabel = (line: string | null) => !!line && /^[^.?!।]{1,40}[:：]$/u.test(line.trim());
  const under = (at: number) => {
    const lines: (string | null)[] = [];
    for (let i = at + 1; i < out.length && !isLabel(out[i]); i++) {
      const line = out[i];
      if (line === null || line.trim()) lines.push(line);
      else if (lines.length) break;
    }
    return lines;
  };
  const kept = out.filter((line, i) => line !== null && !(isLabel(line) && under(i).length && under(i).every((l) => l === null)));
  return { rules: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), title: titled ? facts : null };
}

// A section of objections, which the AI moves into Questions people ask, and one of questions already.
const OBJECTIONS = /objection|आपत्ति|ऑब्जेक्शन|అభ్యంతర|ఆబ్జెక్షన్|ஆட்சேப|மறுப்பு/iu;
const QUESTIONS = /\bfaqs?\b|question|\bq\s*&\s*a\b|प्रश्न|सवाल|ప్రశ్న|கேள்வி/iu;

/** Whether `note` names `heading`: every word of it, by its first five letters ("objection" for "Objections"). */
function namesHeading(note: string, heading: string): boolean {
  const said = new Set(wordsOf(note).map((w) => w.slice(0, 5)));
  return wordsOf(heading).every((w) => said.has(w.slice(0, 5)));
}

/**
 * The AI's answer fitted to an agent's limits with the owner's words kept, and the notes for the
 * owner: what the checks found first, then what was moved, split or joined, then the AI's own
 * notes that hold up, then what was left out. The first `always` notes are ones the owner must see;
 * of the rest, a long list can be cut short. `lost` is what to ask the AI to put back. `builtIn`
 * is whether the agent's built-in end rule is on.
 */
export function fitPastedScript(
  answer: Record<string, unknown>,
  pasted: string,
  business = "",
  builtIn = true
): { script: RawScript; notes: string[]; always: number; lost: { line: string; words: string[]; placeholder?: true }[] } {
  const { script, callRules: copiedRules, leftOut: listed, notes: aiNotes } = readScript(answer, pasted);
  const checks: string[] = [];
  const moves: string[] = [];
  const pastedLines = pasted.split("\n");

  script.welcome = ownWords(script.welcome, pasted);
  // Steps the AI called by their number, which its notes name them by ("in "5"").
  const renamed: [string, string][] = [];
  for (const step of script.steps) {
    step.prompt = quotesBack(ownWords(step.prompt, pasted), pasted);
    // An item of a numbered list without a heading is called by its first words, not its number.
    if (/^[\d\s.)]*$/u.test(step.label)) {
      const label = fitLabel(cleanLabel(firstWords(step.prompt)), LIMITS.stepLabel);
      if (step.label.trim()) renamed.push([step.label.trim(), label]);
      step.label = label;
    } else step.label = ownLine(step.label, pasted);
  }
  for (const faq of script.faqs) {
    faq.question = ownLine(faq.question, pasted);
    faq.answer = ownWords(faq.answer, pasted);
  }
  // An end rule is one line of its box, so the pasted text's line breaks don't come back into it.
  // Rules listed under a shared lead-in ("Call cut karo agar:") each get it, so each says when. A
  // rule that already does, like "If they're rude, end the call", is left as it is.
  const asEndRule = (copy: string) => {
    const rule = ownWords(copy, pasted, false).replace(/^(?:[-•]|\*(?=\s)|\d{1,2}[.)](?=\s))\s*/u, "");
    if (SAYS_WHEN.test(rule) || ENDS.test(rule)) return rule;
    const lead = leadIn(rule, pasted);
    return lead && !plain(rule).startsWith(plain(lead)) ? `${lead} ${rule}` : rule;
  };
  script.endRules = script.endRules.map(asEndRule);

  // Every step gets its own key and every jump names a step by key, so joins and splits can follow them.
  const keys = new Set<string>();
  const keyFor = new Map<string, string>();
  script.steps.forEach((step, i) => {
    const base = step.key || step.label || `step_${i + 1}`;
    let key = base;
    for (let n = 2; keys.has(key); n++) key = `${base}_${n}`;
    keys.add(key);
    if (step.key && !keyFor.has(step.key)) keyFor.set(step.key, key);
    keyFor.set(key, key);
    step.key = key;
  });
  for (const step of script.steps) if (step.label && !keyFor.has(step.label)) keyFor.set(step.label, step.key);
  for (const step of script.steps) {
    step.next = step.next.map((b) => ({ ...b, to: keyFor.get(b.to) ?? "" })).filter((b) => b.to && b.to !== step.key && b.when);
  }
  // Which of the owner's sections each step holds, for "go to Step 3" once steps are joined.
  const holds = new Map(script.steps.map((s) => [s.key, [s.label]]));
  // The step holding the owner's section `heading`: by its whole heading, or else by the first
  // words of a long one when only one step has them.
  const holding = (heading: string) => {
    const by = (same: (label: string) => boolean) => script.steps.flatMap((s, i) => ((holds.get(s.key) ?? []).some(same) ? [i] : []));
    const exact = by((label) => plain(label) === plain(heading));
    const near = exact.length ? exact : by((label) => sameHeading(label, heading));
    return exact.length || near.length === 1 ? near[0] : -1;
  };

  // The opening line is said before the steps start, so a step or rules that repeat it would greet twice.
  const first = script.steps[0];
  if (first && script.welcome) {
    first.prompt = withoutOpeningLine(first.prompt, script.welcome);
    if (!first.prompt && !first.next.length) script.steps.shift();
  }

  // The owner's rules for the whole call go first, where the agent reads them before anything else.
  const rulesOf = ownRules(ownWords(copiedRules, pasted), pasted, script, business);
  const placed = placeRules(withoutOpeningLine(rulesOf.rules, script.welcome), pasted, script.steps.map((s) => s.label));
  for (const { line, to } of placed.back) {
    const step = script.steps.find((s) => s.label === to);
    if (step && !plain(step.prompt).includes(plain(line))) step.prompt = `${step.prompt}\n${line}`.trim();
  }
  const callRules = relist(placed.rules).trim();
  if (callRules) {
    const top = script.steps[0];
    if (top) top.prompt = `${callRules}\n\n${top.prompt}`.trim();
    else script.steps.push({ key: "call_rules", label: fitLabel(bare(callRules.split("\n")[0]) || "Rules for the call", LIMITS.stepLabel), prompt: callRules, next: [] });
    const where = `the top of step 1${top ? `, “${short(top.label, 40)}”` : ""}`;
    const title = rulesOf.title ? plain(rulesOf.title.title) : "";
    const rules = callRules.split("\n").filter((l) => l.trim() && !headingOf(l) && plain(l) !== title);
    const moved = placed.moved.map((m) => `“${short(m.line, 60)}” from “${short(m.from, 30)}”`).join(", ");
    if (rulesOf.title) {
      moves.push(`Your title “${short(rulesOf.title.title, 70)}” is at ${where}, as it names “${rulesOf.title.words.join("”, “")}”, which the script doesn't say anywhere else.`);
    }
    if (placed.moved.length && placed.moved.length >= rules.length) {
      moves.push(`${moved} ${placed.moved.length === 1 ? "is" : "are"} about the whole call, so ${placed.moved.length === 1 ? "it's" : "they're"} at ${where}. If you move or switch off that step, move ${placed.moved.length === 1 ? "it" : "them"} too.`);
    } else if (rules.length) {
      moves.push(`Your rules for the whole call are at ${where}. If you move or switch off that step, move them too.`);
      if (placed.moved.length) moves.push(`${moved} ${placed.moved.length === 1 ? "is" : "are"} with them, as ${placed.moved.length === 1 ? "it's" : "they're"} about the whole call.`);
    }
  }

  // A section too long for one step becomes two (or more), cut where a paragraph or sentence ends.
  // A closing line about the whole section goes at the end of every part.
  script.steps = script.steps.flatMap((step) => {
    if (step.prompt.length <= LIMITS.stepPrompt) return [step];
    const last = step.prompt.slice(step.prompt.lastIndexOf("\n") + 1).trim();
    const whole = WHOLE_SECTION.test(last) && last.length <= 600 ? last : "";
    const room = LIMITS.stepPrompt - (whole ? whole.length + 2 : 0);
    const parts: string[] = [];
    let rest = whole ? step.prompt.slice(0, step.prompt.lastIndexOf(whole)).trim() : step.prompt;
    let where = "";
    while (rest.length > room) {
      const cut = cutAt(rest, room);
      where ||= cut.where;
      parts.push(rest.slice(0, cut.at).trim());
      rest = rest.slice(cut.at).trim();
    }
    if (rest) parts.push(rest);
    moves.push(
      `“${short(step.label, 40)}” was too long for one step, so it's split in ${parts.length} ${where}. Part 2 starts at “${short(parts[1] ?? "", 40)}”.` +
        (whole ? ` “${short(whole, 40)}” is about all of it, so it's at the end of every part.` : "")
    );
    return parts.map((prompt, i) => {
      const suffix = i ? ` (part ${i + 1})` : "";
      return {
        key: i ? `${step.key}_part_${i + 1}` : step.key,
        label: `${fitLabel(step.label, LIMITS.stepLabel - suffix.length)}${suffix}`,
        prompt: whole ? `${prompt}\n\n${whole}` : prompt,
        next: i === parts.length - 1 ? step.next : [],
      };
    });
  });

  // More sections than an agent can have: join the shortest neighbours, keeping the second one's heading.
  // Steps with jumps of their own, or that a jump leads to, are joined only when nothing else fits.
  const made = script.steps.length;
  const joined: string[] = [];
  const lostJumps: string[] = [];
  while (script.steps.length > LIMITS.steps) {
    const targets = new Set(script.steps.flatMap((s) => s.next.map((b) => b.to)));
    let best = -1;
    let bestSize = Infinity;
    let bestBranches = true;
    for (let i = 0; i + 1 < script.steps.length; i++) {
      const [a, b] = [script.steps[i], script.steps[i + 1]];
      // a, a blank line, b's heading and ":" on its own line, then b.
      const size = a.prompt.length + 2 + b.label.length + 2 + b.prompt.length;
      if (size > LIMITS.stepPrompt) continue;
      const branches = a.next.length > 0 || b.next.length > 0 || targets.has(b.key);
      if ((bestBranches && !branches) || (branches === bestBranches && size < bestSize)) [best, bestSize, bestBranches] = [i, size, branches];
    }
    if (best < 0) break;
    const [a, b] = [script.steps[best], script.steps[best + 1]];
    const next = [...a.next, ...b.next].map((j) => (j.to === b.key ? { ...j, to: a.key } : j));
    lostJumps.push(...next.filter((j) => j.to === a.key).map((j) => `“${short(j.when, 40)}”`));
    const label = `${a.label} and ${b.label}`;
    script.steps.splice(best, 2, {
      key: a.key,
      label: label.length <= LIMITS.stepLabel ? label : a.label,
      prompt: [a.prompt, `${b.label}:\n${b.prompt}`].filter(Boolean).join("\n\n"),
      next: next.filter((j) => j.to !== a.key),
    });
    holds.set(a.key, [...(holds.get(a.key) ?? []), ...(holds.get(b.key) ?? [])]);
    for (const step of script.steps) for (const j of step.next) if (j.to === b.key) j.to = a.key;
    joined.push(`“${short(a.label, 30)}” with “${short(b.label, 30)}”`);
  }
  if (joined.length) moves.push(`Your script makes ${made} steps and an agent can have ${LIMITS.steps}, so short ones are joined: ${joined.join(", ")}.`);
  if (lostJumps.length) moves.push(`Joining steps took away the jump for ${lostJumps.join(", ")}, as it now leads into the same step. Check what the agent does then.`);
  if (script.steps.length > LIMITS.steps) {
    const left = script.steps.slice(LIMITS.steps).map((s) => `“${short(s.label, 30)}”`);
    moves.push(`Only ${LIMITS.steps} steps fit, so these are left out: ${left.join(", ")}. Add them to other steps by hand.`);
  }

  // A jump to the very next step is what happens anyway.
  script.steps.forEach((step, i) => {
    const after = script.steps[i + 1];
    step.next = step.next.filter((b) => !after || b.to !== after.key);
  });

  // An end instruction the AI copied from a step into the end rules as well: the step keeps it, along
  // with what to say first. A rule the paste has in a list of its own as well stays.
  const inPaste = plain(pasted);
  const inSteps = script.steps.map((s) => plain(s.prompt)).join(" | ");
  script.endRules = script.endRules.filter((rule) => {
    const which = plain(ruleCase(rule));
    const pasteHas = occurrences(inPaste, which);
    return which.length < 15 || !pasteHas || pasteHas > occurrences(inSteps, which);
  });

  // An end rule the AI left out as the built-in one is the owner's own when it says more than the
  // built-in rule (which only thanks them and ends the call): sorry first, words to say, or a case
  // of its own. So is any when the built-in rule is off, and one the AI lost. They go back as written.
  const leftOut = listed.filter(({ line, why }) => {
    const back =
      ENDS.test(line) &&
      (ADDS_FIRST.test(line) || /built|cover/i.test(why)) &&
      !(builtIn && onlyBuiltIn(line)) &&
      !/[{[<]/.test(line) &&
      !keeps([inSteps, ...script.endRules.map(plain)].join(" | "), line);
    if (back) script.endRules.push(asEndRule(line));
    return !back;
  });
  // What the AI says it left out but kept after all doesn't excuse anything gone.
  const keptText = () => plain([script.welcome, ...script.steps.map((s) => s.prompt), ...script.faqs.flatMap((f) => [f.question, f.answer]), ...script.endRules].join("\n"));
  const gone = (kept: string) => leftOut.filter(({ line }) => !keeps(kept, line)).map((l) => l.line);
  const ends = lostEndRules(script, pasted, gone(keptText()), builtIn);
  for (const rule of ends.lost) script.endRules.push(asEndRule(rule));

  // Sections of the owner's call flow that became questions: numbered ones and one of objections,
  // not a section of questions already. The look goes past the questions' own lines, which can be
  // bold lines like "**Customer: "It's too costly"**".
  const questioned = new Map<string, string>();
  // A question's own line can carry a label too: **Objection 1: "I'm scared of the pain."**
  const isQuestion = (text: string) =>
    script.faqs.some((f) => {
      const question = plain(withoutPlaceholders(f.question));
      return !!question && ` ${plain(withoutPlaceholders(text))} `.includes(` ${question} `);
    });
  for (const faq of script.faqs) {
    const at = lineOf(pastedLines, withoutPlaceholders(faq.question));
    const heading = at < 0 ? null : headingAbove(pastedLines, at, isQuestion);
    if (heading && (heading.numbered || OBJECTIONS.test(heading.text)) && !QUESTIONS.test(heading.text) && holding(heading.text) < 0) {
      questioned.set(plain(heading.text), heading.text);
    }
  }

  // "Go to स्टेप 5" or "12వ సెక్షన్‌కి" in the owner's text: the call flow numbers steps by where they
  // are now, so the number follows the section it meant. A section's number is in its heading: a
  // "Step 5:" or "Section 5 –" one, or a numbered one like "5. Book the slot" that a step or the
  // questions now hold, as a list inside a section is numbered too.
  const numbered = new Map<number, { text: string; named: boolean }[]>();
  for (const line of pastedLines) {
    const inner = line.replace(/^[\s#>*•-]+/u, "").replace(EMOJI, "");
    const heading = headingOf(line);
    const named = inner.match(STEP_HEADING) ?? (heading?.numbered ? inner.match(SECTION_HEADING) : null);
    const n = Number(named ? named[1] : heading?.numbered ? inner.match(/^\d{1,2}/)?.[0] : 0);
    if (n) numbered.set(n, [...(numbered.get(n) ?? []), { text: named ? bare(named[2]) : (heading?.text ?? ""), named: !!named }]);
  }
  const sectionOf = (n: number) => {
    const headings = numbered.get(n) ?? [];
    for (const { text } of headings) {
      const at = holding(text);
      if (at >= 0) return { heading: text, at };
    }
    const gone = headings.find((h) => h.named || questioned.has(plain(h.text)));
    return gone ? { heading: gone.text, at: -1 } : null;
  };
  // One note for each number, naming every place that has it.
  const told = new Map<number, { list: string[]; places: string[]; note: (places: string, many: boolean) => string }>();
  const tell = (n: number, list: string[], where: string, note: (places: string, many: boolean) => string) => {
    const it = told.get(n) ?? { list, places: [], note };
    if (!it.places.includes(where)) it.places.push(where);
    told.set(n, it);
  };
  const renumber = (text: string, where: string) =>
    text.replace(STEP_REFERENCE, (said: string, word?: string, n1?: string, n2?: string, word2?: string) => {
      const number = n1 ?? n2 ?? "";
      const n = Number(number);
      // "Section 80C" or "part 2 of the payment" isn't a section when no heading has its number.
      if (!IS_STEP_WORD.test(word ?? word2 ?? "") && !numbered.has(n)) return said;
      const section = sectionOf(n);
      const at = section?.at ?? -1;
      if (at + 1 === n) return said;
      if (at >= 0) {
        const now = said.replace(number, String(at + 1));
        const label = short(script.steps[at].label, 40);
        tell(n, moves, where, (places, many) => `${places} said “${said}”, and that section is step ${at + 1} now, “${label}”, so ${many ? "they say" : "it says"} “${now}”.`);
        return now;
      }
      // A number we can't place may still be right; one past the end can't be.
      const heading = section?.heading;
      if (heading !== undefined) {
        tell(n, checks, where, (places, many) => `${places} ${many ? "say" : "says"} “${said}”, which was “${short(heading, 40)}” in your text and isn't a step now. Check where it should send the caller.`);
      } else if (n > script.steps.length) {
        tell(n, checks, where, (places, many) => `${places} ${many ? "say" : "says"} “${said}”, but there are ${script.steps.length} steps now. Check which step it means.`);
      }
      return said;
    });
  for (const step of script.steps) step.prompt = renumber(step.prompt, `“${short(step.label, 40)}”`);
  for (const faq of script.faqs) faq.answer = renumber(faq.answer, `the answer to “${short(faq.question, 40)}”`);
  script.endRules = script.endRules.map((rule) => renumber(rule, `the end rule “${short(rule, 40)}”`));
  for (const { list, places, note } of told.values()) {
    const named = places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}` : places[0];
    list.push(note(named.charAt(0).toUpperCase() + named.slice(1), places.length > 1));
  }

  for (const { token, where } of leftoverPlaceholders(script)) {
    checks.push(`“${token}” is still in ${where}. Nothing fills it on a call, so the agent would say it as it is: take it out, or put in a detail a call fills.`);
  }

  const enquiry = script.welcome.match(/\{\{\s*(lead_enquiry|interested_in)\s*\}\}/)?.[1];
  if (enquiry && !pasted.includes(`{{${enquiry}}}`)) {
    const sentence = script.welcome.split(SENTENCE_END).find((s) => s.includes(`{{${enquiry}}}`)) ?? script.welcome;
    const heard = sentence.replace(/\{\{\s*(lead_enquiry|interested_in)\s*\}\}/g, enquiry === "lead_enquiry" ? GENERIC_ENQUIRY : "").replace(/\s{2,}/g, " ");
    checks.push(
      enquiry === "lead_enquiry"
        ? `The opening line now says what the lead enquired about. When a lead didn't say, the caller hears “${short(heard, 140)}”, so check it reads well.`
        : `The opening line now says what the lead is interested in. For a general enquiry that part is empty, so the caller hears “${short(heard, 140)}”: check it reads well.`
    );
  }

  if (script.welcome.length > LIMITS.welcome) {
    checks.push(`The opening line is longer than ${LIMITS.welcome.toLocaleString("en-IN")} characters, so its end is cut. Shorten it in the Opening line box.`);
  }
  if (script.faqs.length > LIMITS.faqs) checks.push(`Only the first ${LIMITS.faqs} questions fit; ${script.faqs.length - LIMITS.faqs} more are left out.`);
  const longFaq = script.faqs.slice(0, LIMITS.faqs).find((f) => f.question.length > LIMITS.faqQuestion || f.answer.length > LIMITS.faqAnswer);
  if (longFaq) {
    checks.push(
      longFaq.question.length > LIMITS.faqQuestion
        ? `The question “${short(longFaq.question)}” is longer than ${LIMITS.faqQuestion} characters, so its end is cut.`
        : `The answer to “${short(longFaq.question)}” is too long for one question, so its end is cut.`
    );
  }
  if (script.endRules.length > LIMITS.endRules) checks.push(`Only the first ${LIMITS.endRules} rules for ending the call fit; ${script.endRules.length - LIMITS.endRules} more are left out.`);
  const longRule = script.endRules.slice(0, LIMITS.endRules).find((r) => r.length > LIMITS.endRule);
  if (longRule) checks.push(`The end rule “${short(longRule)}” is longer than ${LIMITS.endRule} characters, so its end is cut.`);

  for (const question of madeUpQuestions(script, pasted)) {
    checks.push(`The question “${short(question)}” isn't in your text: the AI wrote it. Check it and its answer, or put that part back in its step.`);
  }
  for (const question of bareQuestions(script)) {
    checks.push(`The question “${short(question)}” doesn't say what the caller asks, so the agent can't tell when to give its answer. Write the question in, or put that part back in its step.`);
  }

  if (questioned.size) {
    const names = [...questioned.values()].map((h) => `“${short(h, 40)}”`);
    const named = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
    moves.push(`${named} ${names.length > 1 ? "were sections" : "was a section"} of your text and ${names.length > 1 ? "are" : "is"} now in Questions people ask.`);
  }

  const title = titleFacts(script, pasted, business);
  if (title) {
    checks.push(`Your title “${short(title.title, 70)}” names “${title.words.join("”, “")}”, which the script doesn't say anywhere. If the agent should know it, add it to a step.`);
  }

  // The note above on sections now in Questions people ask says what the AI's own about them would.
  const sections = [...questioned.values()];
  const said = checkedNotes(aiNotes, pasted, script)
    .filter((n) => !/^moved\b.*questions people ask/i.test(n) || !sections.some((h) => namesHeading(n, h)))
    .map((n) => renamed.reduce((note, [was, now]) => note.replaceAll(`"${was}"`, `“${now}”`).replaceAll(`“${was}”`, `“${now}”`), n))
    .map((n) => clip(n, 300));
  const kept = keptText();
  const lost = lostWords(script, pasted, gone(kept), builtIn);
  // AI notes that explain a sentence reworded around a placeholder, which the owner must then see.
  const explains: string[] = [];
  for (const { line, words, placeholder } of lost) {
    if (!placeholder) {
      checks.push(`Your text has “${words.join("”, “")}” in “${short(line, 70)}”, but the script doesn't. Check nothing was lost there.`);
      continue;
    }
    // A note explains a sentence when it names every placeholder in it and quotes what it says now.
    for (const sentence of words) {
      const tokens = sentence.match(ANY_PLACEHOLDER) ?? [];
      const note = said.find((n) => tokens.every((t) => n.includes(t)) && [...n.matchAll(NEW_WORDING)].length > 0);
      if (note && !explains.includes(note)) explains.push(note);
      else if (!note) checks.push(`“${short(sentence, 80)}” had a placeholder, and the script says something else there now. Check it still says what you want.`);
    }
  }

  // What the AI says it left out, if the paste has it and the script doesn't after all. Another
  // app's buttons and hints and an AI chat's words aren't the owner's script, so they go unsaid.
  const own = plain(pasted);
  const leftNotes: string[] = [];
  for (const { line, why } of leftOut) {
    const words = plain(line);
    if (!words || keeps(kept, line) || !own.includes(words) || /\b(app|editor|button|hint|label|counter|example|chat)\b/i.test(why)) continue;
    leftNotes.push(`Left out “${short(line.replace(/^(?:[-•*]\s*|\d{1,2}[.)]\s+)/u, ""), 90)}”${why ? `: ${why.replace(/[.\s]+$/, "")}` : ""}.`);
  }
  for (const rule of ends.covered) leftNotes.push(`Left out “${short(rule, 90)}”: the built-in end rule already does this.`);

  const always = [...checks, ...moves, ...explains];
  return { script, notes: [...always, ...said.filter((n) => !explains.includes(n)), ...leftNotes], always: always.length, lost: lost.filter((l) => !l.placeholder) };
}
