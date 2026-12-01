/**
 * When the platform's own calls may ring a customer: 9 am to 9 pm in the business's time zone.
 * Campaign windows must sit inside these hours (a database check), and callbacks wait for them.
 * So does a lead form's first call: one sent at night is called back in the business's morning
 * (create-lead.ts). A lead ad's first call still rings at once.
 */

export const CALLING_HOURS = { start: 9, end: 21, text: "9 am to 9 pm" } as const;

const FALLBACK_ZONE = "Asia/Kolkata";

type LocalParts = { year: number; month: number; day: number; hour: number; minute: number };

// The wall-clock reading of `at` in `timeZone`; an unknown zone name (Intl throws) reads as India's.
function localParts(at: Date, timeZone: string | null | undefined): LocalParts {
  const read = (zone: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
        .formatToParts(at)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)])
    ) as LocalParts;
  try {
    return read(timeZone || FALLBACK_ZONE);
  } catch {
    return read(FALLBACK_ZONE);
  }
}

export function withinCallingHours(timeZone: string | null | undefined, at = new Date()): boolean {
  const { hour } = localParts(at, timeZone);
  return hour >= CALLING_HOURS.start && hour < CALLING_HOURS.end;
}

/** When a call due at `at` may ring: then, in calling hours, or else the next 9 am. */
export function nextCallingTime(at: Date, timeZone: string | null | undefined): Date {
  if (withinCallingHours(timeZone, at)) return at;
  const local = localParts(at, timeZone);
  const day = local.hour >= CALLING_HOURS.end ? local.day + 1 : local.day;
  const wall = Date.UTC(local.year, local.month - 1, day, CALLING_HOURS.start);
  // 9 am read as UTC, moved by the zone's offset; done twice so a clock change overnight is met.
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const shown = localParts(new Date(guess), timeZone);
    guess = wall - (Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute) - guess);
  }
  return new Date(guess);
}
