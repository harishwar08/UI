const UNITS: [number, string][] = [
  [60, "s"],
  [60, "m"],
  [24, "h"],
  [7, "d"],
  [4.35, "w"],
  [12, "mo"],
];

/** "2m ago", "5h ago", "2w ago", as the reference's Recents column. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  let value = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (value < 45) return "just now";
  for (const [step, unit] of UNITS) {
    if (value < step) return `${Math.floor(value)}${unit} ago`;
    value /= step;
  }
  return `${Math.floor(value)}y ago`;
}
