import { LANGUAGES, USE_CASES } from "@/landing/content";

/**
 * The choices on the "Contact us for setup" form. The form shows them and the API accepts only
 * these, so a change here reaches both.
 */

export const BUSINESS_TYPES = [...USE_CASES.map((u) => u.title), "Shop or retail", "Other"];

export const AGENT_JOBS = [
  "Call back new leads",
  "Answer incoming calls",
  "Book appointments or visits",
  "Follow-ups and reminders",
  "Calling campaigns",
];

/** The last chip on "What should the agent do?": it opens a box for the visitor's own answer. */
export const OTHER = "Other";
export const OTHER_MAX = 120;

export const CALL_VOLUMES = ["Under 500", "500 – 2,000", "2,000 – 10,000", "Over 10,000", "Not sure yet"];

export { LANGUAGES };

export const NOTES_MAX = 1000;
