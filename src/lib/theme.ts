/**
 * The app's colour mode: Light or Dark. Until someone picks one, the app follows the device's setting.
 * The landing page has its own switch.
 */
export type ThemeChoice = "light" | "dark";

/** The visitor's choice, in localStorage. No value means they haven't picked one yet. */
export const THEME_STORAGE_KEY = "app-theme";

/**
 * Runs in <head> before anything paints, so a saved Dark choice never shows a white flash.
 * A saved choice goes on <html data-theme>; with none, it's left off and globals.css follows the device.
 * Kept in step with savedThemeChoice and applyThemeChoice.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

/** The choice the visitor saved, or null when they haven't picked one. */
export function savedThemeChoice(): ThemeChoice | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

export const DEVICE_DARK_QUERY = "(prefers-color-scheme: dark)";

/** The mode showing now: the saved choice, or the device's when there's none. */
export function readThemeChoice(): ThemeChoice {
  const saved = savedThemeChoice();
  if (saved) return saved;
  try {
    return window.matchMedia(DEVICE_DARK_QUERY).matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Puts a choice on <html>; null takes it off, so the page follows the device. */
export function applyThemeChoice(choice: ThemeChoice | null) {
  const root = document.documentElement;
  if (choice) root.setAttribute("data-theme", choice);
  else root.removeAttribute("data-theme");
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked (private window): the choice still applies to this page.
  }
  applyThemeChoice(choice);
}
