/** The Settings sections, in the order they are listed, with what each holds. */
export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", description: "Your name, contact details, language and time zone." },
  { id: "business", label: "Business", description: "Your business's name, contact details, address and GST number." },
  { id: "team", label: "Team and roles", description: "Who can sign in to this business, and what they can do." },
  { id: "notifications", label: "Notifications", description: "Where call results go, and which emails you get." },
  { id: "calling", label: "Calling", description: "When calls go out, how unanswered calls are retried, and numbers never to call." },
  { id: "billing", label: "Billing and credits", description: "Your plan, call credit balance and recent charges." },
  { id: "security", label: "Security", description: "Your password and where you're signed in." },
  { id: "appearance", label: "Appearance", description: "How the app looks on this device." },
  { id: "data", label: "Data and privacy", description: "Download your data, or close your account." },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

export function settingsSection(value: unknown): (typeof SETTINGS_SECTIONS)[number] {
  return SETTINGS_SECTIONS.find((s) => s.id === value) ?? SETTINGS_SECTIONS[0];
}
