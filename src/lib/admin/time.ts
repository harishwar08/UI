/** India time helpers for the admin portal: "today" and "this month" start at midnight IST. */

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** Midnight IST today, as an ISO instant. */
export function istDayStart(now = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - IST_OFFSET_MS).toISOString();
}

/** Midnight IST on the 1st of this month, as an ISO instant. */
export function istMonthStart(now = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  ist.setUTCDate(1);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - IST_OFFSET_MS).toISOString();
}

export function minutesAgo(minutes: number, now = new Date()): string {
  return new Date(now.getTime() - minutes * 60_000).toISOString();
}
