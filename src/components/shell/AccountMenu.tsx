"use client";

import Link from "next/link";
import { useRef } from "react";

import { TopBarIcon, TopBarMenu } from "@/components/shell/TopBarMenu";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ThemeSwitch } from "@/components/ui/ThemeSwitch";

export type AccountSummary = { businessName: string; email: string; userName: string | null };

const ROW = "flex w-full cursor-pointer items-center rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition hover:bg-background";

/** Who's signed in, to which business, and the account's links: settings, credits, colour mode, log out. */
export function AccountMenu({ businessName, email, userName }: AccountSummary) {
  const confirm = useConfirm();
  // Outside the panel, which unmounts when the menu closes for the "are you sure" question.
  const logoutForm = useRef<HTMLFormElement>(null);
  const initial = (businessName.trim() || email).charAt(0).toUpperCase();

  async function logOut(close: () => void) {
    close();
    const confirmed = await confirm({
      title: "Are you sure you want to log out?",
      message: "You'll need to log in again to get back to your dashboard.",
      confirmLabel: "Log out",
    });
    if (confirmed) logoutForm.current?.submit();
  }
  const avatar = (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-semibold text-surface lg:h-11 lg:w-11 lg:text-base">
      {initial}
    </span>
  );

  return (
    <>
      <form ref={logoutForm} action="/auth/logout" method="post" hidden />
      <TopBarMenu
        label={`Account: ${businessName}`}
        panelClassName="sm:w-72"
        triggerClassName="flex shrink-0 cursor-pointer items-center gap-3 rounded-2xl transition hover:opacity-90 2xl:pr-1"
        trigger={
          <>
            {avatar}
            <span className="hidden max-w-44 min-w-0 text-left leading-tight 2xl:block">
              <span className="block truncate text-[15px] font-semibold text-ink">{businessName}</span>
              <span className="block truncate text-sm text-muted">{email}</span>
            </span>
            <span className="hidden text-muted 2xl:block">
              <TopBarIcon size={16}>
                <path d="m6 9 6 6 6-6" />
              </TopBarIcon>
            </span>
          </>
        }
      >
        {(close) => (
          <>
            <div className="flex items-center gap-3 border-b border-border p-4">
              {avatar}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{businessName}</p>
                <p className="truncate text-sm text-muted">{userName && userName !== businessName ? `${userName} · ${email}` : email}</p>
              </div>
            </div>
            <div className="p-2">
              <Link href="/dashboard/settings" onClick={close} className={ROW}>
                Settings
              </Link>
              <Link href="/dashboard/usage" onClick={close} className={ROW}>
                Usage & credits
              </Link>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
              <span className="text-sm text-muted">Colour mode</span>
              <ThemeSwitch compact />
            </div>
            <div className="border-t border-border p-2">
              <button type="button" onClick={() => logOut(close)} className={ROW}>
                Log out
              </button>
            </div>
          </>
        )}
      </TopBarMenu>
    </>
  );
}
