"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/accounts", label: "Accounts" },
  { href: "/admin/activity", label: "Activity" },
  { href: "/admin/requests", label: "Setup requests" },
] as const;

/** The admin portal's top bar: sections on the left, who is signed in and Sign out on the right. */
export function AdminNav({ email, newRequests }: { email: string; newRequests: number }) {
  const path = usePathname();
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));

  return (
    <header className="sticky top-0 z-10 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/admin" className="text-sm font-semibold tracking-tight text-neutral-100">
            Repeat Free <span className="font-normal text-neutral-400">admin</span>
          </Link>
          <nav aria-label="Admin sections" className="flex flex-wrap gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active(link.href) ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 ${
                  active(link.href) ? "bg-neutral-100 text-neutral-900" : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
                }`}
              >
                {link.label}
                {link.href === "/admin/requests" && newRequests > 0 && (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-semibold text-white">{newRequests}</span>
                )}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-neutral-400 sm:inline">{email}</span>
          <form action="/auth/logout" method="post">
            <button
              type="submit"
              className="rounded-md border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm font-medium text-neutral-300 transition hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
