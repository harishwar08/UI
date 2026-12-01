"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { TopBarIcon, TopBarMenu } from "@/components/shell/TopBarMenu";
import { VOICE_TIERS, WELCOME_CLOSED_COOKIE, type VoiceTierId } from "@/lib/billing/plans";

const NEW_AGENT = "/dashboard/studio/agents/new";

export type WelcomeCreditsProps = {
  businessId: string;
  firstName: string | null;
  credits: number;
  /** The talk the free credits cover with each tier's voices: "3 min", "2 min 30 s". */
  talkTime: Record<VoiceTierId, string>;
};

const GIFT = (
  <>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
  </>
);

/**
 * A new business's welcome, in the top bar: its free credits and what they're for. A row of its
 * own on a phone, a gift button up to wide screens, and the credits named beside it there.
 * Shown until the business spends them or the owner hides it.
 */
export function WelcomeCredits({ businessId, firstName, credits, talkTime }: WelcomeCreditsProps) {
  const pathname = usePathname();
  const [shown, setShown] = useState(true);
  if (!shown) return null;

  function hide() {
    setShown(false);
    document.cookie = `${WELCOME_CLOSED_COOKIE}=${businessId}; path=/; max-age=31536000; samesite=lax`;
  }

  const title = `${firstName ? `Welcome, ${firstName}! ` : "Welcome! "}You have ${credits} free credits.`;
  // Said once when the credits last as long in either tier, as they do when both buy the same whole blocks.
  const cover =
    talkTime.natural === talkTime.natural_pro
      ? `${talkTime.natural} of talk time with any voice`
      : `${talkTime.natural} of talk time with a ${VOICE_TIERS.natural.name} voice, or ${talkTime.natural_pro} with ${VOICE_TIERS.natural_pro.name}`;

  return (
    <TopBarMenu
      label={title}
      className="max-sm:order-last max-sm:w-full"
      panelClassName="sm:w-96"
      triggerClassName="flex h-9 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-full border border-accent/25 bg-accent-soft px-3 text-accent shadow-xs transition hover:border-accent/50 sm:w-9 sm:justify-center sm:px-0 lg:h-11 lg:w-11 xl:w-auto xl:rounded-2xl xl:px-4"
      trigger={
        <>
          <TopBarIcon size={18}>{GIFT}</TopBarIcon>
          <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold sm:hidden">You have {credits} free credits</span>
          <span className="hidden text-sm font-semibold xl:block">{credits} free credits</span>
          <span className="text-xs font-semibold sm:hidden">Start ›</span>
        </>
      }
    >
      {(close) => (
        <div className="p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white" aria-hidden>
              <TopBarIcon size={18}>{GIFT}</TopBarIcon>
            </span>
            <div className="min-w-0">
              <p className="text-base font-semibold text-ink">{title}</p>
              <p className="mt-1 text-sm text-muted">
                Create your agent and hear it on a real phone call: your credits cover {cover}. Talking to it in the browser is
                free.
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-4">
            <button type="button" onClick={hide} className="cursor-pointer text-sm font-medium text-muted transition hover:text-ink">
              Don&apos;t show again
            </button>
            {pathname !== NEW_AGENT ? (
              <Link
                href={NEW_AGENT}
                onClick={close}
                className="inline-flex items-center justify-center rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:bg-accent"
              >
                Create your agent
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </TopBarMenu>
  );
}
