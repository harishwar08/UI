import type { AgentLanguage } from "@/lib/voice/agent-settings";
import type { ExampleMedia, TemplateDefinition } from "@/lib/whatsapp/provider";

/**
 * The message templates a follow-up opens with. Meta only lets a business start a chat
 * with a template it approved, so connecting a number submits these to its WhatsApp account
 * (see followupTemplateDefinitions); a number added by hand needs them submitted under exactly
 * these names. The body here is the English text, used to show the message in the log.
 */
export const FOLLOWUP_TEMPLATES = {
  image: {
    name: "call_details_followup",
    body: (name: string, business: string) => `Hi ${name}, here are the details you asked for on your call with ${business}.`,
  },
  document: {
    name: "call_document_followup",
    body: (name: string, business: string) => `Hi ${name}, here is the ${business} brochure you asked for on the call.`,
  },
} as const;

// The templates' wording in each language they are submitted in. Each body takes the
// customer's name as {{1}} and the business's name as {{2}}; its button sends the rest of the files.
const WORDING: Record<string, { image: string; document: string; button: string }> = {
  en: {
    image: "Hi {{1}}, here are the details you asked for on your call with {{2}}.",
    document: "Hi {{1}}, here is the {{2}} brochure you asked for on the call.",
    button: "Send more photos",
  },
  te: {
    image: "హాయ్ {{1}}, {{2}} తో మీ కాల్‌లో మీరు అడిగిన వివరాలు ఇవిగో.",
    document: "హాయ్ {{1}}, కాల్‌లో మీరు అడిగిన {{2}} బ్రోచర్ ఇదిగో.",
    button: "మరిన్ని ఫోటోలు పంపండి",
  },
  hi: {
    image: "नमस्ते {{1}}, {{2}} के साथ आपकी कॉल पर आपने जो जानकारी माँगी थी, वह यहाँ है।",
    document: "नमस्ते {{1}}, कॉल पर आपने {{2}} का जो ब्रोशर माँगा था, वह यह है।",
    button: "और फ़ोटो भेजें",
  },
};

/** Every follow-up template in every language, as submitted for a newly connected number. */
export function followupTemplateDefinitions(
  businessName: string,
  examples: { image: ExampleMedia; document: ExampleMedia }
): TemplateDefinition[] {
  return Object.entries(WORDING).flatMap(([language, wording]) =>
    (["image", "document"] as const).map((kind) => ({
      name: FOLLOWUP_TEMPLATES[kind].name,
      language,
      category: "utility" as const,
      header: { kind, example: examples[kind] },
      body: wording[kind],
      bodyExample: ["Ravi", businessName.trim().slice(0, 60) || "Sri Homes"],
      quickReplies: [wording.button],
    }))
  );
}

export const FOLLOWUP_TEMPLATE_NAMES = [FOLLOWUP_TEMPLATES.image.name, FOLLOWUP_TEMPLATES.document.name];

/** What the button sends back: the call whose remaining files to send. */
export const sendMorePayload = (callAttemptId: string) => `more:${callAttemptId}`;

export const FALLBACK_LANGUAGE = "en";

// Meta's language codes. A template missing in the call's language falls back to English.
const TEMPLATE_LANGUAGE: Record<AgentLanguage, string> = {
  English: "en",
  Hindi: "hi",
  Telugu: "te",
  Tamil: "ta",
  Kannada: "kn",
  Malayalam: "ml",
  Marathi: "mr",
  Bengali: "bn",
  Gujarati: "gu",
  Punjabi: "pa",
  Odia: "or",
};

export function templateLanguage(language: AgentLanguage): string {
  return TEMPLATE_LANGUAGE[language] ?? FALLBACK_LANGUAGE;
}

/** Meta's error when a template has no approved translation in the language asked for. */
export const TEMPLATE_LANGUAGE_MISSING = 132001;

// Names the platform gives leads it knows nothing about; a greeting should not use them.
const PLACEHOLDER_NAMES = new Set(["valued customer", "inbound caller", "browser preview", "customer", "unknown"]);

/** The name to greet a lead by in a template: theirs, or "there" ("Hi there"). */
export function greetingName(leadName: string | null | undefined): string {
  const name = (leadName ?? "").replace(/\s+/g, " ").trim();
  return name && !PLACEHOLDER_NAMES.has(name.toLowerCase()) ? name.slice(0, 60) : "there";
}
