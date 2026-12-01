/**
 * The {{variables}} the Studio's picker offers, in plain words. Each one is filled on every call
 * (CALL_VARIABLES and SYSTEM_VARIABLES in compile.ts; a test keeps them in step).
 */
export const PICKER_VARIABLES: { name: string; label: string }[] = [
  { name: "lead_name", label: "The caller's name" },
  { name: "lead_enquiry", label: "What they enquired about" },
  { name: "interested_in", label: "What they're interested in (empty for a general enquiry)" },
  { name: "lead_phone", label: "The caller's phone number" },
  { name: "business_name", label: "Your business's name" },
  { name: "business_type", label: "Your type of business" },
  { name: "call_context", label: "Why we're calling, such as the callback they asked for" },
  { name: "system__time", label: "The date and time now" },
];

// "{{" or "@" (after a space or at the start), then a partial name, right before the cursor.
// "@" in the middle of a word, as in an email address, doesn't count.
const TRIGGER = /(\{\{\s*|(?:^|(?<=\s))@)(\w*)$/;

/** Whether the text before the cursor asks for a variable: how many characters to replace, and the name typed so far. */
export function variableTrigger(beforeCursor: string): { length: number; query: string } | null {
  const match = beforeCursor.match(TRIGGER);
  return match ? { length: match[0].length, query: match[2] } : null;
}
