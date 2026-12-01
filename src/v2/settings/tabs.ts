export const SETTINGS_TABS = ["api-key", "secrets", "webhooks"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** The tab a URL asks for (?tab=, or the old ?section=notifications); API Key, as in the reference, otherwise. */
export function settingsTab(tab: unknown, section: unknown): SettingsTab {
  if (typeof tab === "string" && (SETTINGS_TABS as readonly string[]).includes(tab)) return tab as SettingsTab;
  if (section === "notifications") return "webhooks";
  return "api-key";
}
