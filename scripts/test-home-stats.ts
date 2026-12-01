/**
 * Checks the Home stats maths: day, week and month windows, the month's pace, rate rows and the
 * saved weekly goal. Run with `npx tsx scripts/test-home-stats.ts` from ui-v2.
 */
import {
  callsThisMonth,
  callsLastWeekSoFar,
  callsThisWeek,
  callsToday,
  callsYesterday,
  daysLeftInWeek,
  DEFAULT_WEEKLY_GOAL,
  monthPace,
  parseGoal,
  percent,
  rateRows,
  startOfWeek,
  tallyOf,
  type HomeCall,
} from "../src/v2/home/stats/stats";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

/** A call at a local date and hour, so the checks hold in any time zone. */
function call(id: string, y: number, m: number, d: number, h: number, extra: Partial<HomeCall> = {}): HomeCall {
  return {
    id,
    agentId: "a1",
    campaign: null,
    connected: false,
    interested: false,
    visitBooked: false,
    createdAt: new Date(y, m - 1, d, h).toISOString(),
    ...extra,
  };
}

// Wednesday 2 Dec 2026, mid-afternoon.
const NOW = new Date(2026, 11, 2, 15);

const CALLS: HomeCall[] = [
  call("today-1", 2026, 12, 2, 9, { connected: true, interested: true, visitBooked: true }),
  call("today-2", 2026, 12, 2, 14),
  call("mon", 2026, 11, 30, 11, { connected: true, campaign: "Diwali" }),
  call("sun-before", 2026, 11, 29, 20, { connected: true }),
  call("dec-1", 2026, 12, 1, 10, { connected: true, interested: true, agentId: "a2", campaign: "Diwali" }),
  call("tomorrow", 2026, 12, 3, 10),
];

function windows() {
  assert(startOfWeek(NOW).getDate() === 30, "the week starts on Monday 30 Nov");
  assert(callsToday(CALLS, NOW).length === 2, "today counts only 2 Dec");
  assert(callsThisWeek(CALLS, NOW).length === 5, "this week runs Monday to Sunday and skips the Sunday before");
  assert(callsThisMonth(CALLS, NOW).length === 4, "this month holds 1 Dec, both 2 Dec calls and the future 3 Dec call");
}

function comparisons() {
  assert(callsYesterday(CALLS, NOW).map((c) => c.id).join() === "dec-1", "yesterday is 1 Dec only");
  const lastWeek = [call("prev-mon", 2026, 11, 23, 9), call("prev-wed-late", 2026, 11, 25, 18), call("prev-thu", 2026, 11, 26, 9)];
  assert(callsLastWeekSoFar(lastWeek, NOW).map((c) => c.id).join() === "prev-mon", "last week counts only up to the same moment");
  assert(daysLeftInWeek(NOW) === 5, "Wednesday leaves five days including today");
  assert(daysLeftInWeek(new Date(2026, 11, 6, 12)) === 1, "Sunday leaves one");
  assert(daysLeftInWeek(new Date(2026, 10, 30, 12)) === 7, "Monday leaves seven");
}

function tallies() {
  const today = tallyOf(callsToday(CALLS, NOW));
  assert(today.calls === 2 && today.connected === 1 && today.interested === 1 && today.visits === 1, "today's tally adds up");
  assert(tallyOf([]).calls === 0, "no calls gives a zero tally");
}

function pace() {
  const days = monthPace(CALLS, NOW);
  assert(days.length === 31, "December has 31 bars");
  assert(days[0]!.calls === 1 && days[0]!.connected === 1, "1 Dec has one connected call");
  assert(days[1]!.isToday && days[1]!.calls === 2 && days[1]!.visits === 1, "2 Dec is today with two calls and a visit");
  assert(days[2]!.isFuture && !days[1]!.isFuture, "3 Dec is in the future, today is not");
  assert(days.slice(3).every((d) => d.calls === 0), "later days are empty");
}

function rates() {
  assert(percent(1, 3) === 33, "a third rounds to 33%");
  assert(percent(5, 0) === 0, "dividing by nothing gives 0%");

  const month = callsThisMonth(CALLS, NOW);
  const rows = rateRows(month, (c) => c.agentId ?? "Other", [
    { key: "a1", label: "Priya" },
    { key: "a2", label: "Ravi" },
    { key: "a3", label: "Idle" },
  ]);
  assert(rows.map((r) => r.key).join(",") === "a1,a2,a3", "busiest agent first, the idle one still listed last");
  assert(rows[0]!.calls === 3 && rows[0]!.connected === 1, "Priya made three calls, one connected");
  assert(rows[2]!.calls === 0, "the idle agent shows with no calls");

  const byCampaign = rateRows(month, (c) => c.campaign ?? "No campaign", []);
  assert(byCampaign.some((r) => r.key === "No campaign" && r.calls === 3), "calls outside a campaign group together");
}

function goal() {
  assert(parseGoal("250") === 250, "a saved goal is read back");
  assert(parseGoal(null) === DEFAULT_WEEKLY_GOAL, "no saved goal gives the default");
  assert(parseGoal("-5") === DEFAULT_WEEKLY_GOAL, "a negative goal is ignored");
  assert(parseGoal("12.5") === DEFAULT_WEEKLY_GOAL, "a fraction is ignored");
  assert(parseGoal("abc") === DEFAULT_WEEKLY_GOAL, "text is ignored");
}

windows();
comparisons();
tallies();
pace();
rates();
goal();
console.log("All home stats tests passed.");
