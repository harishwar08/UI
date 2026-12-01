import { PromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";

import type { CallOutcomeLabel, CallTranscriptTurn } from "@/lib/database.types";
import { getAnalysisModel } from "@/lib/voice/analysis-model";
import { qualityInstructions, readQuality, type CallQuality } from "@/lib/voice/call-quality";
import { choiceKey, type CaptureField, type CapturedValue } from "@/lib/voice/capture-fields";
import { readWhatsAppRequest, type WhatsAppRequest } from "@/lib/whatsapp/request";

export type CallAnalysis = {
  summary: string;
  visitRequested: boolean | null;
  preferredVisitAt: string | null;
  outcome: CallOutcomeLabel | null;
  sentiment: "positive" | "neutral" | "negative" | null;
  unansweredQuestions: string[];
  topics: string[];
  captured: CapturedValue[];
  /** When the customer asked to be called back, as an ISO date-time; null when they did not. */
  callbackAt: string | null;
  /** Whether the customer asked to be sent details on WhatsApp; null when the call could not be analysed. */
  whatsappRequested: boolean | null;
  /** What they asked for and on which number; null unless they asked. */
  whatsappRequest: WhatsAppRequest | null;
  /** How the agent did against what a good call does; null when it has no list, or the call couldn't be analysed. */
  quality: CallQuality | null;
};

/** When the call happened and where, so "call me at nine thirty" can become an exact time. */
export type CallTimeContext = { startedAt?: string | null; timeZone?: string | null };

/**
 * visits: also read a visit the customer agreed to and when. Only Studio agents that book visits
 * ask for it, so every other agent's analysis is exactly as before.
 * quality: what the owner says a good call does, to mark the call against (call-quality.ts).
 */
export type AnalysisOptions = { visits?: boolean; quality?: string[] };

const OUTCOMES: CallOutcomeLabel[] = [
  "interested",
  "not_interested",
  "callback_requested",
  "wrong_number",
  "no_answer",
  "unclear",
];
const SENTIMENTS = ["positive", "neutral", "negative"] as const;
type Sentiment = (typeof SENTIMENTS)[number];

function isOutcome(value: unknown): value is CallOutcomeLabel {
  return (OUTCOMES as unknown[]).includes(value);
}

function isSentiment(value: unknown): value is Sentiment {
  return (SENTIMENTS as readonly unknown[]).includes(value);
}

type LeadQuality = "good" | "bad" | "unclear";
const LEAD_QUALITY_LABEL: Record<LeadQuality, string> = {
  good: "Good lead",
  bad: "Bad lead",
  unclear: "Unclear lead",
};
// An outcome this clear decides the verdict, so the summary never contradicts the outcome.
const QUALITY_BY_OUTCOME: Partial<Record<CallOutcomeLabel, LeadQuality>> = {
  interested: "good",
  callback_requested: "good",
  not_interested: "bad",
  wrong_number: "bad",
};

const TRUTHY = new Set(["true", "yes", "y", "1", "interested", "confirmed"]);
const FALSY = new Set(["false", "no", "n", "0", "not_interested", "declined"]);

function transcriptToText(transcript: CallTranscriptTurn[]): string {
  return transcript
    .map((turn) => `${turn.role === "agent" ? "Agent" : "Customer"}: ${turn.en_text}`)
    .join("\n");
}

function coerceBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (TRUTHY.has(normalized)) return true;
    if (FALSY.has(normalized)) return false;
  }
  return null;
}

function coerceDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function readVisitIntent(finalVariables: Record<string, unknown> | null) {
  return {
    visitRequested: coerceBoolean(
      finalVariables?.visit_requested ?? finalVariables?.wants_visit
    ),
    preferredVisitAt: coerceDate(
      finalVariables?.preferred_visit_at ?? finalVariables?.preferred_date
    ),
  };
}

/** When the call was and where, so a date said on it can be placed. */
export type CaptureTime = { calledAt: Date; timeZone: string };

/**
 * One choice, by its number on the list (how the model is asked), by matching words, or by the
 * number it was echoed with ("2. ₹50 lakh – 1 crore"); else null.
 */
function pickChoice(field: CaptureField, value: unknown): string | null {
  const choices = field.choices ?? [];
  const byNumber = (n: number) => (Number.isInteger(n) ? (choices[n - 1] ?? null) : null);
  if (typeof value === "number") return byNumber(value);
  if (typeof value !== "string") return null;
  if (/^\s*\d+\s*$/.test(value)) return byNumber(Number(value));
  const wanted = choiceKey(value);
  const named = choices.find((choice) => choiceKey(choice) === wanted);
  if (named) return named;
  const numbered = value.match(/^\s*(\d+)[.)]\s+/);
  return numbered ? byNumber(Number(numbered[1])) : null;
}

export function coerceCaptured(field: CaptureField, value: unknown, time: CaptureTime): CapturedValue["value"] {
  if (value === null || value === undefined || value === "") return null;

  switch (field.type) {
    case "choice":
      return pickChoice(field, value);
    case "yes_no":
      return coerceBoolean(value);
    case "number": {
      if (typeof value === "number") return Number.isFinite(value) ? value : null;
      const text = String(value).trim();
      // Only plain figures become numbers; "around 20 thousand" stays as words rather than becoming 20.
      return /^[₹\s\d,.-]+$/.test(text) && /\d/.test(text)
        ? Number(text.replace(/[^\d.-]/g, ""))
        : text.slice(0, 200);
    }
    case "date":
      if (typeof value === "object") return resolveSaidDate(value, time.calledAt, time.timeZone);
      return coerceDate(value) ?? String(value).slice(0, 200);
    default:
      return String(value).trim().slice(0, 200) || null;
  }
}

/** Every configured field gets an entry, null when the call never covered it. */
export function readCaptured(fields: CaptureField[], raw: unknown, time: CaptureTime): CapturedValue[] {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return fields.map((field) => ({
    key: field.key,
    label: field.label,
    value: coerceCaptured(field, source[field.key], time),
    ...(field.required ? { required: true as const } : {}),
  }));
}

// A date as the customer said it, worked out into a date here, as a callback's time is.
const DATE_SHAPE = `an object read from the customer's words, or null: "said" (their words
      for it), "day" ("today", "tomorrow", "day_after_tomorrow" or a weekday),
      "date" (the day of the month), "hour" and "minute" exactly as said (no
      24-hour time, no guessing AM or PM), "part_of_day" ("morning", "afternoon",
      "evening" or "night") and "unsure" (true for a day none of these can
      express, such as "next month"); each null when not said`;

/** What the analysis is asked for each field. Choices go by number, so a Telugu or ₹ choice comes back exactly. */
export function captureInstructions(fields: CaptureField[]): string {
  if (!fields.length) return "";
  const lines = fields.map((f) => {
    const shape =
      f.type === "yes_no"
        ? "true or false"
        : f.type === "number"
          ? "a number"
          : f.type === "date"
            ? DATE_SHAPE
            : f.type === "choice"
              ? `the number of the one choice that fits, from: ${(f.choices ?? []).map((c, i) => `${i + 1}. ${c}`).join("; ")}`
              : "short text";
    return `  - "${f.key}": ${f.label}${f.hint ? ` (${f.hint})` : ""} — ${shape}`;
  });
  return `- "captured": an object with exactly these keys. Use null for anything the
  customer did not clearly say:
${lines.join("\n")}`;
}

function toStringList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, limit);
}

/** Models wrap JSON in prose or fences often enough to be worth handling. */
export function extractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/g, "");
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/**
 * The owner reads the verdict first: "Good lead: <why>. Next step: <what>." then the call
 * itself. It lives only in the summary text, so nothing else about the call changes.
 */
function withLeadVerdict(
  summary: string,
  outcome: CallOutcomeLabel | null,
  parsed: Record<string, unknown>
): string {
  const asked = typeof parsed.lead_quality === "string" ? parsed.lead_quality.trim().toLowerCase() : "";
  const quality: LeadQuality =
    (outcome && QUALITY_BY_OUTCOME[outcome]) ||
    (asked === "good" || asked === "bad" || asked === "unclear" ? asked : "unclear");
  const sentence = (value: unknown) => {
    const text = typeof value === "string" ? value.trim().replace(/[.\s]+$/, "") : "";
    return text ? `${text}.` : "";
  };
  const reason = sentence(parsed.lead_reason);
  const nextStep = sentence(parsed.next_step);
  const verdict = [`${LEAD_QUALITY_LABEL[quality]}${reason ? `: ${reason}` : "."}`, nextStep && `Next step: ${nextStep}`]
    .filter(Boolean)
    .join(" ");
  return `${verdict} ${summary}`;
}

const MAX_CALLBACK_DAYS = 30;

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
// When a callback asked for by part of day alone ("call me in the evening") goes out.
const PART_OF_DAY_HOUR: Record<string, number> = { morning: 10, afternoon: 14, evening: 18, night: 20 };
// Hours a bare "call me at 10" is taken to mean when it could be either AM or PM.
const WAKING_FROM = 7;
const WAKING_UNTIL = 22;
// A night-time reading this close is kept: "10:52" said at 10:49 PM means tonight.
const IMMINENT_MS = 60 * 60 * 1000;

/** "+05:30" for Asia/Kolkata at that moment, so a local time is anchored correctly. */
function utcOffset(at: Date, timeZone: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  const match = /GMT([+-]\d{2}:\d{2})/.exec(name ?? "");
  return match ? match[1] : "+00:00";
}

function wholeNumber(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** The calendar date `days` after the call in the business's zone, as YYYY-MM-DD. */
function localDate(calledAt: Date, timeZone: string, days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(calledAt);
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The 24-hour readings of an hour as said: "10" is 10:00 or 22:00 unless the part of day settles it. */
function hourReadings(hour: number, partOfDay: string | null): number[] {
  if (hour === 0 || hour >= 13) return [hour];
  const am = hour % 12;
  const pm = am + 12;
  if (partOfDay === "morning") return [am];
  if (partOfDay === "afternoon" || partOfDay === "evening") return [pm];
  // "Night one o'clock" is 1 AM; "night nine" is 9 PM.
  if (partOfDay === "night") return [hour >= 5 && hour !== 12 ? pm : am];
  return [am, pm];
}

function localHour(at: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(at));
}

/**
 * When to call back, worked out here from the time the customer said, so the model only has
 * to read "ten fifty two" as 10 and 52 (it is unreliable at turning that into a date). With
 * AM/PM unknown, waking hours win: "tomorrow at 10" is 10 AM, and a bare "10" said at 11 AM
 * is 10 AM tomorrow, not 10 PM tonight, unless the night-time reading is within the hour.
 * Kept only within a month after the call.
 */
export function resolveCallbackAt(raw: unknown, calledAt: Date, timeZone: string): string | null {
  if (!raw || typeof raw !== "object") return null;
  const words = raw as Record<string, unknown>;
  const offset = utcOffset(calledAt, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  const at = (days: number, hour: number, minute: number) =>
    new Date(`${localDate(calledAt, timeZone, days)}T${pad(hour)}:${pad(minute)}:00${offset}`);

  const candidates: Date[] = [];
  // A bare hour on no named day, either AM or PM.
  let ambiguous = false;
  const inMinutes = wholeNumber(words.in_minutes, 1, MAX_CALLBACK_DAYS * 24 * 60);
  if (inMinutes) {
    candidates.push(new Date(calledAt.getTime() + inMinutes * 60_000));
  } else {
    const partOfDay = typeof words.part_of_day === "string" ? words.part_of_day.trim().toLowerCase() : null;
    const hour = wholeNumber(words.hour, 0, 23);
    const minute = hour === null ? 0 : (wholeNumber(words.minute, 0, 59) ?? 0);

    // Days after the call, as a visit's day is read: "tomorrow", a weekday (which said on that
    // same day may mean today or next week), or a date of the month ("call me on the 23rd").
    // A day that can't be placed leaves no candidates, so no callback rather than a wrong one.
    const days = saidDays(words, calledAt, timeZone);

    let hours =
      hour !== null
        ? hourReadings(hour, partOfDay)
        : partOfDay && partOfDay in PART_OF_DAY_HOUR
          ? [PART_OF_DAY_HOUR[partOfDay]]
          : days
            ? [10]
            : [];
    if (days && days[0] > 0 && hours.length > 1) {
      const waking = hours.filter((h) => h >= WAKING_FROM && h < WAKING_UNTIL);
      if (waking.length) hours = waking;
    }
    ambiguous = !days && hours.length > 1;
    for (const day of days ?? [0, 1]) for (const h of hours) candidates.push(at(day, h, minute));
  }

  const upcoming = candidates
    .filter((c) => !Number.isNaN(c.getTime()) && c.getTime() > calledAt.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
  const awake = (c: Date) => localHour(c, timeZone) >= WAKING_FROM && localHour(c, timeZone) < WAKING_UNTIL;
  let next = upcoming[0];
  if (next && ambiguous && !awake(next) && next.getTime() - calledAt.getTime() > IMMINENT_MS) {
    next = upcoming.find(awake) ?? next;
  }
  return next && next.getTime() - calledAt.getTime() < MAX_CALLBACK_DAYS * 24 * 60 * 60 * 1000 ? next.toISOString() : null;
}

const MAX_VISIT_DAYS = 60;
// A date field's day-and-time is kept within about three months, as far as a date of the month reaches.
const MAX_DATE_DAYS = 100;
// A visit time said without AM or PM is read inside these hours: 7 is 7 PM, 8 is 8 AM, 12 is noon.
const VISIT_FROM = 8;
const VISIT_UNTIL = 20;

/** The days after the call that fall on this day of the month, in the next few months. */
function daysToDate(calledAt: Date, timeZone: string, dayOfMonth: number): number[] {
  const today = new Date(`${localDate(calledAt, timeZone, 0)}T12:00:00Z`);
  const days: number[] = [];
  for (let month = 0; month < 3; month++) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + month, dayOfMonth, 12));
    // The 31st of a 30-day month rolls into the next one; such a month has no such day.
    if (date.getUTCDate() !== dayOfMonth) continue;
    const ahead = Math.round((date.getTime() - today.getTime()) / 86_400_000);
    if (ahead >= 0) days.push(ahead);
  }
  return days;
}

/**
 * The days after the call a day the customer named can fall on: "tomorrow", a weekday, a date
 * of the month, or a weekday and a date that agree. Null when they named no day; empty when the
 * day can't be placed (the model wasn't sure, or a weekday and a date disagree).
 */
function saidDays(words: Record<string, unknown>, calledAt: Date, timeZone: string): number[] | null {
  if (words.unsure === true) return [];
  const dayWord = typeof words.day === "string" ? words.day.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  const dayOfMonth = wholeNumber(words.date, 1, 31);
  if (!dayWord && dayOfMonth === null) return null;

  const weekday = WEEKDAYS.indexOf(dayWord);
  const todayWeekday = new Date(`${localDate(calledAt, timeZone, 0)}T12:00:00Z`).getUTCDay();
  const weekdayAhead = (weekday - todayWeekday + 7) % 7;
  const named =
    dayWord === "today"
      ? [0]
      : dayWord === "tomorrow"
        ? [1]
        : dayWord === "day_after_tomorrow"
          ? [2]
          : weekday >= 0
            ? [weekdayAhead, weekdayAhead + 7]
            : null;
  if (dayWord && !named) return [];
  const dated = dayOfMonth === null ? null : daysToDate(calledAt, timeZone, dayOfMonth);
  if (dated && named) {
    // Said with a day, the date is its next one: "Monday the 28th" when the 28th is a Wednesday is
    // a slip, not a Monday the 28th months away. A weekday comes every week, so the date only has
    // to fall on it; "tomorrow" has to be the date.
    const next = dated[0];
    if (next === undefined) return [];
    return (weekday >= 0 ? (next - weekdayAhead) % 7 === 0 : named.includes(next)) ? [next] : [];
  }
  return dated ?? named;
}

/** The first of `days` at the time said that is still ahead of the call, within `horizonDays`. */
function firstAhead(words: Record<string, unknown>, days: number[], hour: number, calledAt: Date, timeZone: string, horizonDays: number): string | null {
  const minute = wholeNumber(words.minute, 0, 59) ?? 0;
  const partOfDay = typeof words.part_of_day === "string" ? words.part_of_day.trim().toLowerCase() : null;
  const readings = hourReadings(hour, partOfDay);
  const inHours = readings.filter((h) => h >= VISIT_FROM && h < VISIT_UNTIL);
  const hours = readings.length > 1 && inHours.length ? inHours : readings;

  const offset = utcOffset(calledAt, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  const next = days
    .flatMap((day) => hours.map((h) => new Date(`${localDate(calledAt, timeZone, day)}T${pad(h)}:${pad(minute)}:00${offset}`)))
    .filter((c) => !Number.isNaN(c.getTime()) && c.getTime() > calledAt.getTime())
    .sort((a, b) => a.getTime() - b.getTime())[0];
  return next && next.getTime() - calledAt.getTime() < horizonDays * 24 * 60 * 60 * 1000 ? next.toISOString() : null;
}

/**
 * When a visit the customer agreed to takes place, worked out here like a callback, but stricter:
 * it goes into the owner's calendar, so nothing is made up. Without a clock time, a day, or with
 * a day the model wasn't sure of, it's null and the owner confirms the time. A date and a day
 * that don't agree are null too. Kept only within two months after the call.
 */
export function resolveVisitAt(raw: unknown, calledAt: Date, timeZone: string): string | null {
  if (!raw || typeof raw !== "object") return null;
  const words = raw as Record<string, unknown>;
  const hour = wholeNumber(words.hour, 0, 23);
  const days = saidDays(words, calledAt, timeZone);
  if (hour === null || !days?.length) return null;
  return firstAhead(words, days, hour, calledAt, timeZone, MAX_VISIT_DAYS);
}

/**
 * A date field's answer, read the way a visit is: a day and a time make a date-time, a day alone
 * is the date (YYYY-MM-DD), and anything else keeps the customer's own words, or null.
 */
export function resolveSaidDate(raw: unknown, calledAt: Date, timeZone: string): string | null {
  if (!raw || typeof raw !== "object") return null;
  const words = raw as Record<string, unknown>;
  const said = typeof words.said === "string" ? words.said.trim().slice(0, 200) : "";
  const days = saidDays(words, calledAt, timeZone);
  const hour = wholeNumber(words.hour, 0, 23);
  if (days?.length) {
    if (hour === null) return localDate(calledAt, timeZone, days[0]);
    const at = firstAhead(words, days, hour, calledAt, timeZone, MAX_DATE_DAYS);
    if (at) return at;
  }
  return said || null;
}

/**
 * The model's "visit" answer, used only where the call's own variables carried none. A visit
 * agreed without a time the owner can trust is still a visit, just with no time.
 */
function visitFromAnalysis(
  intent: ReturnType<typeof readVisitIntent>,
  raw: unknown,
  calledAt: Date,
  timeZone: string
): ReturnType<typeof readVisitIntent> {
  if (!raw || typeof raw !== "object") return intent;
  return {
    visitRequested: intent.visitRequested ?? true,
    preferredVisitAt: intent.preferredVisitAt ?? resolveVisitAt(raw, calledAt, timeZone),
  };
}

/** The model's "whatsapp" answer: anything but a request object means the customer didn't ask. */
export function whatsAppAsk(raw: unknown): Pick<CallAnalysis, "whatsappRequested" | "whatsappRequest"> {
  const request = readWhatsAppRequest(raw);
  return { whatsappRequested: request !== null, whatsappRequest: request };
}

// Brace-free prose, as the template reads { } as its own variables.
export const VISIT_INSTRUCTIONS = `- "visit": null unless the customer agreed to come for a visit, an appointment
  or a meeting in person. Otherwise an object read from the CUSTOMER's own
  words, with the same care about misheard numbers as "callback":
    "said": the customer's words for the day and time, copied from the
      transcript; an empty string if they agreed without naming either.
    "day": "today", "tomorrow", "day_after_tomorrow" (ellundi, parson) or a
      weekday such as "sunday"; null if none of these was said.
    "date": the day of the month as a number if they named one ("the 28th" =
      28), else null.
    "unsure": true if they named a day none of these can express, such as
      "next week" or "after Diwali", else false.
    "hour", "minute": the clock time exactly as said, as numbers; null if no
      clock time was said. Do not convert to 24-hour or guess AM/PM.
    "part_of_day": "morning", "afternoon", "evening" or "night" if said, or
      AM/PM, else null.
`;

function fallbackSummary(text: string): string {
  const condensed = text.replace(/\s+/g, " ").trim();
  return condensed.slice(0, 400) + (condensed.length > 400 ? "..." : "");
}

function emptyAnalysis(
  summary: string,
  intent: ReturnType<typeof readVisitIntent>,
  fields: CaptureField[]
): CallAnalysis {
  return {
    summary,
    ...intent,
    outcome: null,
    sentiment: null,
    unansweredQuestions: [],
    topics: [],
    captured: fields.map((field) => ({ key: field.key, label: field.label, value: null, ...(field.required ? { required: true as const } : {}) })),
    callbackAt: null,
    whatsappRequested: null,
    whatsappRequest: null,
    quality: null,
  };
}

/** Filled with {outcomes}, {visit}, {capture}, {quality} and {text}; a test formats it, so a stray brace shows. */
export const ANALYSIS_TEMPLATE = `
You are analysing a sales call so the business can improve its voice agent and
follow up with the right prospects. The transcript may be in Telugu, Hindi or
English, often written in Latin letters; always answer in English.

Return ONLY a JSON object with these keys:
- "summary": 2-4 short sentences for the business owner covering what the
  customer asked, what they were told, and any follow-up agreed.
- "lead_quality": one of good, bad, unclear. Judge only from what the CUSTOMER
  said and agreed to:
    good = they showed interest: asked about price, availability, location or
    details, agreed to a visit, an order, a callback or to receive information.
    bad = they said they are not interested, it is the wrong person, they asked
    not to be called, or they are clearly not a buyer.
    unclear = the call ended before they showed either.
- "lead_reason": one short sentence saying what the customer said that shows
  this, e.g. "Asked for prices and wants the catalogue on WhatsApp".
- "next_step": the follow-up agreed on the call, or the best next action for
  the business if none was agreed, e.g. "Call back on Saturday with the price list".
- "callback": null unless the customer asked to be called back at a time or
  after a while. Otherwise an object read from the CUSTOMER's own words. The
  agent sometimes mishears numbers, so if it repeated back a different time,
  ignore its version even when the customer then said "ok"; use a time the
  agent offered only if the customer gave none and agreed to it.
    "said": the customer's words for the time, copied from the transcript.
    "in_minutes": for a delay ("after two hours" = 120, "in 5 minutes" = 5),
      else null.
    "day": "today", "tomorrow", "day_after_tomorrow" (ellundi, parson) or a
      weekday such as "monday"; null if not said.
    "date": the day of the month as a number if they named one ("the 23rd",
      "23 tareeku" = 23), else null. A number said for when to call that is
      not a clock time, such as "23" after "busy for two days", is a date.
    "hour", "minute": the clock time exactly as said, as numbers ("ten fifty
      two" = 10 and 52, "nine thirty" = 9 and 30, "at 7" = 7 and 0); null if
      no clock time was said. Do not convert to 24-hour or guess AM/PM.
    "part_of_day": "morning", "afternoon", "evening" or "night" if the
      customer (or the agent) said one, or AM/PM, else null.
  Use the customer's time, not the agent's, in "next_step" and "summary".
- "outcome": one of {outcomes}. A voicemail, a recorded message or a call
  assistant answering for the person is no_answer, not wrong_number.
- "sentiment": one of positive, neutral, negative.
- "unanswered_questions": array of questions the CUSTOMER asked that the agent
  failed to answer, answered vaguely, or said it did not know. Quote them close
  to how the customer put them. Empty array if the agent answered everything.
- "topics": array of up to 5 short topic labels, e.g. "pricing", "delivery".
- "whatsapp": null unless the CUSTOMER asked to be sent something on WhatsApp
  (details, photos, a brochure, a price list, a location), or clearly said yes
  when the agent offered to send it there. Otherwise an object:
    "items": what they asked for, as short English words, e.g. ["photos",
      "3BHK floor plan", "price list"]; an empty array if they just wanted
      "the details".
    "phone": another number they gave for WhatsApp, as digits, else null.
  A customer who said no, or only "ok" while the agent was still talking, did
  not ask.
{visit}{capture}{quality}

Only use what is in the transcript. Do not invent details.

Transcript:
"""
{text}
"""

JSON:
`;

export async function analyzeCall(
  transcript: CallTranscriptTurn[] | null,
  finalVariables: Record<string, unknown> | null,
  captureFields: CaptureField[] = [],
  time: CallTimeContext = {},
  options: AnalysisOptions = {}
): Promise<CallAnalysis> {
  const intent = readVisitIntent(finalVariables);
  const calledAt = time.startedAt && !Number.isNaN(Date.parse(time.startedAt)) ? new Date(time.startedAt) : new Date();
  const timeZone = time.timeZone || "Asia/Kolkata";

  if (!transcript?.length) {
    return {
      ...emptyAnalysis("No conversation was recorded for this call.", intent, captureFields),
      outcome: "no_answer",
      whatsappRequested: false,
    };
  }

  // Picked up, but nothing from the customer to read. The model would only say so, and its few
  // tokens a minute are better kept for the calls that had a conversation.
  if (!transcript.some((turn) => turn.role === "user")) {
    const summary = withLeadVerdict("Only the agent spoke before the call ended.", "no_answer", {
      lead_quality: "unclear",
      lead_reason: "The customer picked up but said nothing the agent heard",
      next_step: "Call again at another time",
    });
    return { ...emptyAnalysis(summary, intent, captureFields), outcome: "no_answer", whatsappRequested: false };
  }

  const text = transcriptToText(transcript);
  const llm = getAnalysisModel();
  if (!llm) return emptyAnalysis(fallbackSummary(text), intent, captureFields);

  try {
    const prompt = PromptTemplate.fromTemplate(ANALYSIS_TEMPLATE);

    const chain = prompt.pipe(llm).pipe(new StringOutputParser());
    const response = await chain.invoke({
      text: text.slice(0, 8000),
      outcomes: OUTCOMES.join(", "),
      visit: options.visits ? VISIT_INSTRUCTIONS : "",
      capture: captureInstructions(captureFields),
      quality: qualityInstructions(options.quality ?? []),
    });

    const parsed = extractJson(response);
    if (!parsed) return emptyAnalysis(fallbackSummary(text), intent, captureFields);

    // A reply is an analysis even when its outcome isn't one of ours; only a failed one is left blank, to be tried again.
    const outcome: CallOutcomeLabel = isOutcome(parsed.outcome) ? parsed.outcome : "unclear";
    const sentiment = isSentiment(parsed.sentiment) ? parsed.sentiment : null;

    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim() : fallbackSummary(text);

    return {
      summary: withLeadVerdict(summary, outcome, parsed),
      ...(options.visits ? visitFromAnalysis(intent, parsed.visit, calledAt, timeZone) : intent),
      outcome,
      sentiment,
      unansweredQuestions: toStringList(parsed.unanswered_questions, 10),
      topics: toStringList(parsed.topics, 5),
      captured: readCaptured(captureFields, parsed.captured, { calledAt, timeZone }),
      callbackAt: resolveCallbackAt(parsed.callback, calledAt, timeZone),
      ...whatsAppAsk(parsed.whatsapp),
      quality: readQuality(options.quality ?? [], parsed.quality),
    };
  } catch (err) {
    console.warn("[analyzeCall] Falling back to raw transcript:", err);
    return emptyAnalysis(fallbackSummary(text), intent, captureFields);
  }
}
