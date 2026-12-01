/**
 * The account pages' rounded fields and buttons (sign-up, login, password and onboarding), so every
 * form inside AuthShell has the same pill shape. min-h keeps each one above the 44px touch target.
 */

export const FIELD =
  "min-h-13 w-full rounded-full border border-border bg-surface px-5 text-[15px] text-foreground outline-none transition placeholder:text-muted/75 focus:border-accent focus:ring-3 focus:ring-accent/15";

/** The form's main button, dark ink that turns brand blue on hover. */
export const SUBMIT =
  "min-h-13 w-full cursor-pointer rounded-full bg-ink px-5 text-[15px] font-semibold text-surface transition hover:bg-accent disabled:cursor-default disabled:opacity-60";

/** "Continue with Google": white with a fine edge, like Google's own light button, quieter than the submit button. */
export const PROVIDER =
  "flex min-h-13 w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-border bg-surface px-5 text-[15px] font-semibold text-ink shadow-[0_1px_2px_rgb(11_23_51/0.06)] transition hover:border-accent/35 hover:bg-accent-soft/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/20 disabled:cursor-default disabled:opacity-60";
