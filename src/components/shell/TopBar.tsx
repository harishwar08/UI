"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { WelcomeCredits, type WelcomeCreditsProps } from "@/components/billing/WelcomeCredits";
import { AccountMenu, type AccountSummary } from "@/components/shell/AccountMenu";
import { NotificationsMenu } from "@/components/shell/NotificationsMenu";
import { SearchPalette } from "@/components/shell/SearchPalette";
import { TopBarIcon } from "@/components/shell/TopBarMenu";
import { useTopBarPart } from "@/components/shell/useTopBarPart";
import type { CreditLevel, TopBarStatus } from "@/lib/data/topbar";

const STATUS_POLL_MS = 20_000;

const PILL = "flex h-9 shrink-0 items-center rounded-full border shadow-xs transition lg:h-11 lg:rounded-2xl";

function LiveCalls({ status }: { status: TopBarStatus | null }) {
  const live = status?.live ?? 0;
  const on = live > 0;
  const headline = !status ? "Calls" : on ? `${live} on ${live === 1 ? "a call" : "calls"} now` : "No calls right now";
  const today = status ? `${status.today.calls} today · ${status.today.pickedUp} picked up` : " ";

  return (
    <Link
      href="/dashboard/calls"
      aria-label={status ? `${headline}. ${today}. See calls.` : "See calls"}
      className={`${PILL} gap-2 px-3 lg:px-4 ${
        on
          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          : "border-border bg-surface text-foreground hover:border-accent/40"
      }`}
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
        {on ? <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping" /> : null}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${on ? "bg-emerald-500" : "bg-muted/40"}`} />
      </span>
      <span className="text-sm font-semibold tabular-nums lg:hidden">{status ? `${live} live` : "–"}</span>
      <span className="hidden text-left leading-tight lg:block">
        <span className="block text-[13px] font-semibold tabular-nums">{headline}</span>
        <span className={`block text-xs tabular-nums ${on ? "opacity-80" : "text-muted"}`}>{today}</span>
      </span>
    </Link>
  );
}

const CREDIT_TONE: Record<CreditLevel, string> = {
  ok: "border-border bg-surface text-ink",
  low: "border-warn/40 bg-warn/10 text-warn",
  out: "border-danger/40 bg-danger/10 text-danger",
};

function Credits({ status }: { status: TopBarStatus | null }) {
  const credits = status?.credits;
  // Red says calls have stopped; while billing isn't enforced an empty balance doesn't stop them.
  const level = credits?.level === "out" && !credits.enforced ? "low" : (credits?.level ?? "ok");
  const summary = !credits
    ? "Usage and credits"
    : level === "out" && credits.enforced
      ? `${credits.balance} left: calls have stopped until you add credits`
      : credits.stoppedVoice && credits.enforced
        ? `${credits.balance} left: agents with a ${credits.stoppedVoice} voice have stopped calling until you add credits`
        : `${credits.balance}, about ${credits.talkTime} of calls at ${credits.ratePerMinute} a minute${credits.cheaperVoice ? `, more with a ${credits.cheaperVoice} voice` : ""}`;

  return (
    <div className={`${PILL} gap-1 pl-3 pr-1 lg:gap-2 lg:pl-3.5 lg:pr-1.5 ${CREDIT_TONE[level]}`}>
      <Link href="/dashboard/usage" aria-label={summary} title={summary} className="flex items-center gap-2.5">
        <span className="hidden lg:block">
          <TopBarIcon size={18}>
            <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
            <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
          </TopBarIcon>
        </span>
        <span className="text-sm font-semibold tabular-nums lg:hidden">{credits?.balance ?? "₹–"}</span>
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-[13px] font-semibold tabular-nums">{credits?.balance ?? "₹–"}</span>
          <span className={`block text-xs ${level === "ok" ? "text-muted" : "opacity-80"}`}>{credits ? `${credits.talkTime} of calls` : " "}</span>
        </span>
      </Link>
      <Link
        href="/dashboard/usage#buy"
        aria-label="Buy credits"
        title="Buy credits"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-surface transition hover:bg-accent/90 lg:h-8 lg:w-8"
      >
        <TopBarIcon size={16}>
          <path d="M12 5v14M5 12h14" />
        </TopBarIcon>
      </Link>
    </div>
  );
}

/**
 * The bar above every dashboard page: search, a new business's welcome, calls going on now, the
 * credit balance, notifications and the account menu. Stays at the top while the page scrolls, on
 * screens wide enough for the sidebar. Help (HelpMenu) and the setup guide (SetupGuide) are off for now.
 */
export function TopBar({
  businessId,
  account,
  welcome,
}: {
  businessId: string;
  account: AccountSummary;
  welcome: WelcomeCreditsProps | null;
}) {
  const pathname = usePathname();
  const { data: status } = useTopBarPart<TopBarStatus>("status", { everyMs: STATUS_POLL_MS, key: pathname });

  return (
    <div className="relative z-30 flex flex-wrap items-center gap-1.5 bg-background px-4 pt-3 sm:flex-nowrap sm:gap-2 md:sticky md:top-0 md:-mt-3 md:px-5 md:pb-2 lg:gap-2.5">
      <SearchPalette />
      {welcome ? <WelcomeCredits {...welcome} /> : null}
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2 lg:gap-2.5">
        <LiveCalls status={status} />
        <Credits status={status} />
        <NotificationsMenu businessId={businessId} />
        <AccountMenu {...account} />
      </div>
    </div>
  );
}
