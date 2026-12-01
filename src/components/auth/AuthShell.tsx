import Link from "next/link";
import type { ReactNode } from "react";

import { CAPABILITIES, LANGUAGES, SITE_NAME } from "@/landing/content";
import { LogoMark } from "@/landing/ui/LogoMark";

import { HyderabadPanel } from "./HyderabadPanel";

type Props = { title: string; description: string; children: ReactNode; headerAction?: ReactNode };

/** Line icons for the panel's capabilities, in CAPABILITIES' order: calls, qualifying, booking, follow-ups. */
const CAPABILITY_ICONS = [
  ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"],
  ["M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2", "m16 11 2 2 4-4"],
  ["M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M16 2v4M8 2v4M3 10h18", "m9 16 2 2 4-4"],
  ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"],
];

/**
 * The frame shared by the sign-up, login, password and onboarding pages. On a laptop, the left half is the
 * Hyderabad picture (HyderabadPanel) with a small card in its top-right corner, over the sky, saying what the product
 * does; the form sits on the right under the logo and title. Phones get the form alone.
 * On a laptop the page itself never scrolls: the picture stays put, and a form taller than the screen scrolls
 * in its own column. Short screens get tighter spacing so the login form fits whole.
 * headerAction goes above the form on the right, e.g. onboarding's Sign out. Light only, whatever the dark mode setting.
 */
export function AuthShell({ title, description, children, headerAction }: Props) {
  return (
    // LogoMark is the landing page's and reads its brand blue. data-light-only keeps the app's dark mode
    // (src/app/globals.css) off these pages, like the landing page's.
    <div data-light-only="" className="flex min-h-full flex-1 bg-surface [--lp-brand:#1f4ef0] lg:h-svh lg:overflow-hidden">
      <aside className="hidden p-3 lg:flex lg:w-1/2 xl:p-4">
        <HyderabadPanel>
          <div className="absolute right-4 top-4 w-[296px] rounded-lg bg-surface/95 p-5 shadow-[0_12px_32px_rgb(10_40_120/0.22)] backdrop-blur-sm xl:right-5 xl:top-5">
            <p className="text-xs font-semibold text-accent">{SITE_NAME}</p>
            <h2 className="mt-1 font-display text-lg font-semibold leading-snug tracking-tight text-ink">
              Voice agents for Indian languages
            </h2>
            <ul className="mt-3.5 space-y-2">
              {CAPABILITIES.map((capability, i) => (
                <li key={capability.title} className="flex items-center gap-2.5 text-sm font-medium text-ink">
                  <span className="grid h-7 w-7 flex-none place-items-center rounded-md bg-accent-soft text-accent" aria-hidden>
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      {(CAPABILITY_ICONS[i] ?? []).map((d) => (
                        <path key={d} d={d} />
                      ))}
                    </svg>
                  </span>
                  {capability.title}
                </li>
              ))}
            </ul>
            <p className="mt-3.5 border-t border-border pt-3 text-xs leading-relaxed text-muted">Speaks {LANGUAGES.join(", ")}</p>
          </div>
        </HyderabadPanel>
      </aside>

      <main className="flex flex-1 flex-col lg:overflow-y-auto">
        {headerAction ? <div className="flex justify-end px-6 pt-5 md:px-10">{headerAction}</div> : null}

        <div className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6 short:py-6">
          <div className="w-full max-w-[440px]">
            <Link href="/" aria-label={`${SITE_NAME} home`} className="mx-auto flex w-fit flex-col items-center gap-4 text-ink short:gap-2">
              <span className="grid h-14 w-14 place-items-center short:h-11 short:w-11">
                <LogoMark className="scale-[1.75] short:scale-[1.4]" />
              </span>
              <span className="text-lg font-semibold tracking-tight">{SITE_NAME}</span>
            </Link>
            <h1 className="mt-6 text-center short:mt-4 font-display text-[clamp(28px,4vw,36px)] font-semibold leading-tight tracking-tight text-ink">
              {title}
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-center text-[15px] leading-relaxed text-muted">{description}</p>
            <div className="mt-9 short:mt-6">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
