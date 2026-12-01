/**
 * What an owner wants each call to find out. Shared by the editor, the API,
 * the call dispatcher (to brief the agent) and the analysis (to extract answers).
 */

export type CaptureFieldType = "text" | "number" | "yes_no" | "date" | "choice";

export type CaptureField = {
  key: string;
  label: string;
  type: CaptureFieldType;
  hint?: string;
  /** A choice field's answers, 2 to 12 of them, in the owner's words. */
  choices?: string[];
  /** Kept only when true: the agent makes a point of finding this out. */
  required?: true;
};

export type CapturedValue = {
  key: string;
  label: string;
  value: string | number | boolean | null;
  /** The field was one to make sure of at the time of the call. */
  required?: true;
};

export const MAX_CAPTURE_FIELDS = 8;
export const MAX_CHOICES = 12;
export const MAX_CHOICE = 40;
const MAX_LABEL = 60;
const MAX_HINT = 160;

export const FIELD_TYPE_LABELS: Record<CaptureFieldType, string> = {
  text: "Text",
  number: "Number",
  yes_no: "Yes / No",
  date: "Date / time",
  choice: "Choice",
};

/** The types the business page's editor offers; choice fields are set up in the Studio's Outcomes tab. */
export const BASIC_FIELD_TYPES: CaptureFieldType[] = ["text", "number", "yes_no", "date"];

/** Common asks, offered as one-click additions in the editor. */
export const SUGGESTED_FIELDS: CaptureField[] = [
  { key: "budget", label: "Budget", type: "text", hint: "Price range they mentioned" },
  { key: "product", label: "Product interested in", type: "text" },
  { key: "area", label: "Area / location", type: "text" },
  { key: "buying_timeline", label: "When they plan to buy", type: "text" },
  { key: "exchange_device", label: "Has a phone to exchange", type: "yes_no" },
  { key: "callback_time", label: "Best time to call back", type: "date" },
];

function isFieldType(value: unknown): value is CaptureFieldType {
  return value === "text" || value === "number" || value === "yes_no" || value === "date" || value === "choice";
}

/** A choice as it's compared: case, spacing, dashes and the rupee sign don't make two choices different. */
export function choiceKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/₹|\brs\.?(?=\s|\d|$)/g, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Trimmed, at most 40 characters each and 12 in all, with no two the same. */
export function sanitizeChoices(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const choices: string[] = [];
  for (const item of value) {
    const text = typeof item === "string" ? item.trim().slice(0, MAX_CHOICE).trim() : "";
    const key = choiceKey(text);
    if (!text || !key || seen.has(key)) continue;
    seen.add(key);
    choices.push(text);
    if (choices.length === MAX_CHOICES) break;
  }
  return choices;
}

export function keyFromLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** Drops anything malformed and de-duplicates keys, so stored JSON is always usable. */
export function sanitizeCaptureFields(value: unknown): CaptureField[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const fields: CaptureField[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const label = typeof raw.label === "string" ? raw.label.trim().slice(0, MAX_LABEL) : "";
    const key = keyFromLabel(typeof raw.key === "string" && raw.key ? raw.key : label);
    if (!label || !key || seen.has(key)) continue;

    const hint = typeof raw.hint === "string" ? raw.hint.trim().slice(0, MAX_HINT) : "";
    const choices = raw.type === "choice" ? sanitizeChoices(raw.choices) : [];
    // A choice needs two answers to choose between; with fewer it's read as text.
    const type: CaptureFieldType = raw.type === "choice" ? (choices.length >= 2 ? "choice" : "text") : isFieldType(raw.type) ? raw.type : "text";
    fields.push({
      key,
      label,
      type,
      ...(hint ? { hint } : {}),
      ...(type === "choice" ? { choices } : {}),
      ...(raw.required === true ? { required: true as const } : {}),
    });
    seen.add(key);
    if (fields.length === MAX_CAPTURE_FIELDS) break;
  }

  return fields;
}

export function sanitizeCaptured(value: unknown): CapturedValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is CapturedValue =>
      Boolean(item) && typeof item.key === "string" && typeof item.label === "string"
  );
}

/**
 * A lead's answers across all its calls: each field's newest answer, so a retry that didn't get
 * as far keeps what an earlier call found out. Fields come in the newest call's order, then any
 * only older calls had. A field is required as the newest call that asked for it had it.
 */
export function mergeCaptured(attempts: { captured: unknown; created_at: string }[]): CapturedValue[] {
  const newestFirst = [...attempts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const merged = new Map<string, CapturedValue>();
  for (const attempt of newestFirst) {
    for (const item of sanitizeCaptured(attempt.captured)) {
      const known = merged.get(item.key);
      if (!known) merged.set(item.key, { ...item });
      else if ((known.value === null || known.value === "") && item.value !== null && item.value !== "") {
        merged.set(item.key, { ...known, value: item.value });
      }
    }
  }
  return [...merged.values()];
}

export function formatCapturedValue(item: CapturedValue): string | null {
  if (item.value === null || item.value === "") return null;
  if (typeof item.value === "boolean") return item.value ? "Yes" : "No";
  // A day said without a time.
  if (typeof item.value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.value)) {
    const date = new Date(`${item.value}T12:00:00Z`);
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  }
  if (typeof item.value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(item.value)) {
    const date = new Date(item.value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
    }
  }
  return String(item.value);
}

/** How the briefing starts, so a call can tell whether the agent's synced knowledge already has it. */
export const CAPTURE_HEADING = "INFORMATION TO COLLECT ON THIS CALL:";

/** Appended to the agent's briefing so it asks for these naturally during the call. */
export function captureBriefing(fields: CaptureField[]): string {
  if (!fields.length) return "";
  const lines = fields.map((f) => {
    const choices = f.type === "choice" && f.choices?.length ? `: which of ${f.choices.slice(0, -1).join(", ")} or ${f.choices.at(-1)}` : "";
    return `- ${f.label}${f.hint ? ` (${f.hint})` : ""}${choices}${f.required ? ". Important: make sure you ask about this one" : ""}`;
  });
  return [
    CAPTURE_HEADING,
    "During the conversation, naturally find out the following. Ask one thing at a time,",
    "only when it fits the conversation, and never insist if the customer does not want to say:",
    ...lines,
  ].join("\n");
}
