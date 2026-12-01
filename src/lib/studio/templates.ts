/**
 * Starter agents for the creation wizard: a call flow, common questions and end rules for six
 * kinds of business, in our own words. The wizard adds the agent's name, languages and what it
 * does; an AI draft starts from the template the owner picked.
 *
 * Opening lines are said word for word, so each language has its own, written the way people say
 * them: Telugu and Hindi in the Latin alphabet with everyday English words, as on our live agent.
 * They avoid gendered verbs, since the agent can have any name. {agent} becomes the agent's name.
 */

import {
  LIMITS,
  STUDIO_LANGUAGES,
  sanitizeAgentConfig,
  type AgentConfig,
  type Faq,
  type StudioLanguage,
  type Strictness,
} from "@/lib/studio/agent-config";

export type AgentPurpose = "new_leads" | "call_list" | "inbound";

export const AGENT_PURPOSES: { key: AgentPurpose; label: string; hint: string }[] = [
  { key: "new_leads", label: "Call new leads", hint: "Rings people right after they enquire, from your ads, website or forms." },
  { key: "call_list", label: "Call a list", hint: "Works through a list of people, such as old enquiries or past customers." },
  { key: "inbound", label: "Answer calls", hint: "Picks up when people call your business." },
];

export function isPurpose(value: unknown): value is AgentPurpose {
  return AGENT_PURPOSES.some((p) => p.key === value);
}

type Lines = Partial<Record<StudioLanguage, string>>;
type StepSeed = { key: string; label: string; prompt: string; moveOnWhen?: string };

export type TemplateKey = "real_estate" | "clinic" | "retail" | "education" | "finance" | "home_services";

export type AgentTemplate = {
  key: TemplateKey;
  label: string;
  // Onboarding's business types this template suits, so the wizard can suggest it.
  businessTypes: string[];
  // Words in a typed business type that point to it.
  keywords: string[];
  role: string;
  about: string;
  // The opening line when calling a new lead; other purposes use OPENING.
  welcome: Lines;
  steps: StepSeed[];
  faqs: Faq[];
  endRules: string[];
  strictness: Strictness;
};

/** Opening lines for any business, by what the agent does. */
const OPENING: Record<AgentPurpose, Lines> = {
  new_leads: {
    te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru maa daggara enquiry chesaru kada, oka rendu nimishalu matladavachha?",
    hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne humse enquiry ki thi, kya do minute baat ho sakti hai?",
    en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You recently enquired with us; do you have two minutes to talk?",
  },
  call_list: {
    te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Ippudu oka rendu nimishalu matladavachha?",
    hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Kya abhi do minute baat ho sakti hai?",
    en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. Is now a good time for a quick two-minute chat?",
  },
  inbound: {
    te: "Namaskaram, {{business_name}} ki call chesinanduku thanks andi. Nenu {agent}, cheppandi, meeku ela help cheyagalanu?",
    hi: "Namaste, {{business_name}} mein call karne ke liye shukriya. Main {agent}, bataiye, aapki kya madad karun?",
    en: "Hello, thanks for calling {{business_name}}. This is {agent}; how can I help you today?",
  },
};

/** The step a call starts with, by what the agent does. Callers who rang us need no check. */
const FIRST_STEP: Record<AgentPurpose, StepSeed | null> = {
  new_leads: {
    key: "confirm",
    label: "Confirm the enquiry",
    prompt:
      "Check they made the enquiry and still want help. What they asked about: {{lead_enquiry}}. If they didn't enquire, or aren't interested any more, apologise for the trouble and end the call.",
    moveOnWhen: "they say they're still interested",
  },
  call_list: {
    key: "confirm",
    label: "Check it's a good time",
    prompt:
      "Say in one line why you're calling. Reason, if there is one: {{call_context}}. If they're busy, offer to call back at a time that suits them.",
    moveOnWhen: "they're happy to talk now",
  },
  inbound: null,
};

const CALL_BACK_RULE = "If they ask to be called back later, agree a day and time, then end the call.";

export const TEMPLATES: AgentTemplate[] = [
  {
    key: "real_estate",
    label: "Real estate",
    businessTypes: ["Real estate"],
    keywords: ["real estate", "property", "properties", "realty", "builder", "developer", "plots", "flats", "villas"],
    role: "a sales executive",
    about: "You talk to people looking to buy a home or plot, find out what they need, and book a site visit with our team.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru maa property gurinchi enquiry chesaru kada, oka rendu nimishalu matladavachha?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne hamari property ke baare mein enquiry ki thi, kya do minute baat ho sakti hai?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You enquired about one of our properties; do you have two minutes to talk?",
    },
    steps: [
      {
        key: "need",
        label: "Understand the need",
        prompt: "Ask what they're looking for: a flat, villa or plot, how many bedrooms, which area, and their budget. One question at a time.",
        moveOnWhen: "you know the kind of property, the area and the budget",
      },
      {
        key: "timeline",
        label: "Timeline",
        prompt: "Ask when they plan to buy, and whether they'll need a home loan.",
        moveOnWhen: "you know roughly when they plan to buy",
      },
      {
        key: "visit",
        label: "Book a site visit",
        prompt: "Offer a site visit and agree a day and time that suits them.",
        moveOnWhen: "a day and time is agreed, or they'd rather not visit yet",
      },
      {
        key: "close",
        label: "Wrap up",
        prompt: "Repeat the visit day and time if there is one. Thank them, and say our team will send the location and details.",
      },
    ],
    faqs: [
      { question: "What's the price?", answer: "It depends on the size and the floor. Our team will send the latest price list." },
      { question: "Can I talk to someone from the team?", answer: "Of course. I'll ask someone from the team to call you back." },
    ],
    endRules: [],
    strictness: 3,
  },
  {
    key: "clinic",
    label: "Clinic or hospital",
    businessTypes: ["Healthcare"],
    keywords: ["clinic", "hospital", "dental", "doctor", "health", "physio", "diagnostic", "skin", "eye"],
    role: "the front desk",
    about: "You help patients book a consultation. You never give medical advice.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru appointment kosam enquiry chesaru kada, mee kosam oka slot book cheyyana?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne appointment ke liye enquiry ki thi, kya main aapke liye ek slot book kar doon?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You asked about an appointment; shall I book a slot for you?",
    },
    steps: [
      {
        key: "need",
        label: "Find the need",
        prompt:
          "Ask what they need help with and how long they've had the problem. Don't give medical advice. If they describe severe pain, heavy bleeding, trouble breathing or another emergency, tell them calmly to go to the nearest hospital or call 108 for an ambulance now, then end the call.",
        moveOnWhen: "you know what they need",
      },
      {
        key: "book",
        label: "Book a visit",
        prompt: "Offer to book a consultation. Ask which day and time suits them, and whether they've visited us before.",
        moveOnWhen: "a day and time is agreed",
      },
      {
        key: "confirm_visit",
        label: "Confirm",
        prompt: "Repeat their name, the day and the time, and thank them.",
      },
    ],
    faqs: [
      { question: "What's the consultation fee?", answer: "The front desk will confirm the fee when they confirm your appointment." },
      { question: "Which medicine should I take?", answer: "I can't advise on medicines, but the doctor will help you at your visit." },
    ],
    endRules: [],
    strictness: 4,
  },
  {
    key: "retail",
    label: "Shop or store",
    businessTypes: ["Retail"],
    keywords: ["retail", "shop", "store", "boutique", "showroom", "mart", "electronics", "fashion", "jewellery", "jewelry"],
    role: "a store assistant",
    about: "You help people find the product they want and get it from us, in the store or delivered.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru maa products gurinchi adigaru kada, cheppandi, ela help cheyagalanu?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne hamare products ke baare mein poocha tha, bataiye, kya madad karun?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You asked about our products; how can I help?",
    },
    steps: [
      {
        key: "want",
        label: "Find what they want",
        prompt: "Ask what they're looking for, and the size, colour or model.",
        moveOnWhen: "you know the product they want",
      },
      {
        key: "help",
        label: "Help them choose",
        prompt: "Answer from what you know about our products. If you don't know the stock or the price, say the team will confirm it.",
        moveOnWhen: "they know what they'd like",
      },
      {
        key: "next_step",
        label: "Next step",
        prompt: "Offer to have the team send details, keep the item for them, or help them visit the store.",
      },
    ],
    faqs: [
      { question: "Is it in stock?", answer: "Let me have the team check the stock and get back to you." },
      { question: "Do you deliver?", answer: "The team will confirm delivery to your area." },
    ],
    endRules: [],
    strictness: 2,
  },
  {
    key: "education",
    label: "School or coaching",
    businessTypes: ["Education"],
    keywords: ["education", "school", "college", "coaching", "academy", "tuition", "institute", "classes", "training", "courses"],
    role: "an admissions counsellor",
    about: "You talk to students and parents who enquired about our courses, understand their goals, and book a counselling session or demo class.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru maa courses gurinchi enquiry chesaru kada, oka rendu nimishalu matladavachha?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne hamare courses ke baare mein enquiry ki thi, kya do minute baat ho sakti hai?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You enquired about our courses; do you have two minutes to talk?",
    },
    steps: [
      {
        key: "who",
        label: "Who it's for",
        prompt: "Ask whether the course is for them or for their child, and the student's current class or qualification.",
        moveOnWhen: "you know who the student is",
      },
      {
        key: "goals",
        label: "Goals and timing",
        prompt: "Ask which course or subject they want, and whether they prefer weekday, weekend, online or classroom batches.",
        moveOnWhen: "you know the course and the timing they prefer",
      },
      {
        key: "demo",
        label: "Book a session",
        prompt: "Offer a free counselling session or demo class, and agree a day and time.",
        moveOnWhen: "a day and time is agreed, or they don't want one yet",
      },
      {
        key: "close",
        label: "Wrap up",
        prompt: "Repeat the session time if there is one, thank them, and say the team will send the details.",
      },
    ],
    faqs: [
      { question: "What are the fees?", answer: "Fees depend on the course and batch. The counsellor will share the full fee details." },
      { question: "Is there a scholarship or discount?", answer: "The counsellor will tell you about any offers running now." },
    ],
    endRules: [],
    strictness: 3,
  },
  {
    key: "finance",
    label: "Loans or insurance",
    businessTypes: ["Finance and insurance"],
    keywords: ["finance", "loan", "loans", "insurance", "credit", "mutual fund", "investment", "nbfc", "bank"],
    role: "a customer advisor",
    about: "You talk to people who enquired about a loan or insurance, take their basic details, and set up a call with an advisor.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru loan leda insurance gurinchi enquiry chesaru kada, oka rendu nimishalu matladavachha?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne loan ya insurance ke baare mein enquiry ki thi, kya do minute baat ho sakti hai?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You enquired about a loan or insurance; do you have two minutes to talk?",
    },
    steps: [
      {
        key: "need",
        label: "What they need",
        prompt: "Ask whether they need a loan or insurance, and what it's for.",
        moveOnWhen: "you know what they need",
      },
      {
        key: "details",
        label: "Basic details",
        prompt:
          "Ask the amount or cover they want, their city, and whether they're salaried or self-employed. Never ask for an OTP, a password, a card number or bank details.",
        moveOnWhen: "you have the amount, city and kind of income",
      },
      {
        key: "advisor",
        label: "Set up an advisor call",
        prompt: "Offer a call with one of our advisors and agree a day and time.",
        moveOnWhen: "a time is agreed, or they don't want one",
      },
      {
        key: "close",
        label: "Wrap up",
        prompt: "Repeat the advisor call time if there is one, and thank them.",
      },
    ],
    faqs: [
      { question: "What's the interest rate?", answer: "It depends on your profile. The advisor will tell you the exact rate." },
      { question: "Do you need my bank details?", answer: "No. We never ask for an OTP, password, card number or bank details on a call." },
    ],
    endRules: ["If they start to share an OTP, a password or card details, stop them and say we never ask for these."],
    strictness: 4,
  },
  {
    key: "home_services",
    label: "Home services",
    businessTypes: ["Home services"],
    keywords: ["home service", "repair", "cleaning", "plumb", "electric", "pest", "painting", "carpentry", "ac service", "appliance", "interior"],
    role: "a service coordinator",
    about: "You take service requests: what needs doing, where, and when a technician can come.",
    welcome: {
      te: "Namaskaram {{lead_name}} garu, nenu {agent}, {{business_name}} nunchi matladutunnanu. Meeru service kosam request pettaru kada, konni details teesukovachha?",
      hi: "Namaste {{lead_name}} ji, main {agent}, {{business_name}} se. Aapne service ke liye request di thi, kya main kuch details le loon?",
      en: "Hello {{lead_name}}, this is {agent} from {{business_name}}. You asked for a service visit; can I take a few details?",
    },
    steps: [
      {
        key: "job",
        label: "Understand the job",
        prompt: "Ask what needs doing: a repair, an installation, cleaning or something else, and what the problem is.",
        moveOnWhen: "you know what the job is",
      },
      {
        key: "when_where",
        label: "Where and when",
        prompt: "Ask for their area and a day and time that suits them for the visit.",
        moveOnWhen: "you have the area and a time",
      },
      {
        key: "confirm_visit",
        label: "Confirm",
        prompt: "Repeat the job, the area and the time, and say the technician will call before coming.",
      },
    ],
    faqs: [
      { question: "How much will it cost?", answer: "The technician will tell you the charges after seeing the job, before starting any work." },
      { question: "How soon can someone come?", answer: "We'll try for the time you asked for, and the technician will confirm it." },
    ],
    endRules: [],
    strictness: 3,
  },
];

export function findTemplate(key: unknown): AgentTemplate | null {
  return TEMPLATES.find((t) => t.key === key) ?? null;
}

/** The template that suits a business type, from onboarding's list or a type the owner typed. */
export function suggestedTemplate(businessType: string | null): TemplateKey | null {
  const type = (businessType ?? "").trim().toLowerCase();
  if (!type) return null;
  const exact = TEMPLATES.find((t) => t.businessTypes.some((b) => b.toLowerCase() === type));
  if (exact) return exact.key;
  return TEMPLATES.find((t) => t.keywords.some((word) => type.includes(word)))?.key ?? null;
}

export type WizardChoice = {
  name: string;
  purpose: AgentPurpose;
  language: StudioLanguage;
  extra: StudioLanguage[];
};

/** The wizard's choices from a request body, checked; or what to tell the owner. */
export function readWizardChoice(body: unknown): WizardChoice | { error: string } {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const name = typeof b.name === "string" ? b.name.trim().slice(0, LIMITS.name) : "";
  if (!name) return { error: "Give the agent a name." };
  if (!isPurpose(b.purpose)) return { error: "Choose what the agent will do." };
  const language = STUDIO_LANGUAGES.find((l) => l.code === b.language)?.code;
  if (!language) return { error: "Choose the agent's language." };
  // The config's own rules decide which extra languages a main language can have.
  const { extra } = sanitizeAgentConfig({ languages: { main: language, extra: b.extra } }).languages;
  return { name, purpose: b.purpose, language, extra };
}

/** The opening line for a purpose and language, from the template when it has one; empty when none is written. */
export function openingLine(template: AgentTemplate | null, choice: WizardChoice): string {
  const line = (choice.purpose === "new_leads" ? template?.welcome[choice.language] : undefined) ?? OPENING[choice.purpose][choice.language] ?? "";
  return line.replaceAll("{agent}", choice.name);
}

/**
 * A draft from a template without AI, or a nearly empty one with no template. The voice stays the
 * default; creating the agent picks one for its language.
 */
export function templateDraft(template: AgentTemplate | null, choice: WizardChoice): AgentConfig {
  const first = FIRST_STEP[choice.purpose];
  return sanitizeAgentConfig({
    identity: { name: choice.name, role: template?.role ?? "", about: template?.about ?? "" },
    languages: { main: choice.language, extra: choice.extra },
    script: {
      welcome: openingLine(template, choice),
      steps: template ? [...(first ? [first] : []), ...template.steps] : [],
      strictness: template?.strictness ?? 3,
      faqs: template?.faqs ?? [],
      endRules: template ? [CALL_BACK_RULE, ...template.endRules] : [CALL_BACK_RULE],
      builtInEndRule: true,
    },
  });
}
