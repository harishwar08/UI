/**
 * A person's own preferences, kept in their login's metadata (Supabase Auth user_metadata),
 * so they need no table of their own. The name stays on profiles, where the rest of the
 * app reads it.
 */
export type ProfilePreferences = { phone: string; language: string; timeZone: string };

export const LANGUAGES = ["English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati"];

export const TIME_ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export const DEFAULT_PREFERENCES: ProfilePreferences = { phone: "", language: "English", timeZone: "Asia/Kolkata" };

/** The preferences in a login's metadata, with defaults for anything unset. */
export function readPreferences(metadata: Record<string, unknown> | null | undefined): ProfilePreferences {
  const text = (key: string) => (typeof metadata?.[key] === "string" ? (metadata[key] as string) : "");
  return {
    phone: text("contact_phone"),
    language: LANGUAGES.includes(text("preferred_language")) ? text("preferred_language") : DEFAULT_PREFERENCES.language,
    timeZone: TIME_ZONES.includes(text("time_zone")) ? text("time_zone") : DEFAULT_PREFERENCES.timeZone,
  };
}
