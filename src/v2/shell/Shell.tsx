"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, ViewTransition, type ReactNode } from "react";

import { ToastProvider } from "../ui/Toast";
import { AssistantPanel } from "./AssistantPanel";
import { CommandPalette } from "./CommandPalette";
import { ShellContext, type ShellState } from "./ShellContext";
import { Sidebar } from "./Sidebar";

const COLLAPSED_KEY = "rf-v2-sidebar";

type Props = {
  children: ReactNode;
  businessName: string;
  email: string;
  userName: string | null;
  credits: number | null;
};

/**
 * The app frame: the product rail on the warm canvas, then one white card holding the nav panel,
 * the page, and the assistant when it's open. Ctrl+K searches; Ctrl+B folds the panel to icons.
 */
export function Shell({ children, businessName, email, userName, credits }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Storage blocked: start expanded.
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((was) => {
      try {
        window.localStorage.setItem(COLLAPSED_KEY, was ? "0" : "1");
      } catch {
        // Not remembered; still toggles.
      }
      return !was;
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((o) => !o);
      }
      if (mod && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleCollapsed]);

  const value = useMemo<ShellState>(
    () => ({
      collapsed,
      toggleCollapsed,
      openSearch: () => setSearchOpen(true),
      assistantOpen,
      setAssistantOpen,
      businessName,
      email,
      userName,
      credits,
    }),
    [collapsed, toggleCollapsed, assistantOpen, businessName, email, userName, credits],
  );

  return (
    <ShellContext.Provider value={value}>
      <ToastProvider>
        <div className="rf-app fixed inset-0 flex bg-rf-canvas p-1.5 text-[0.8125rem]">
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-rf-line bg-rf-panel">
            <Sidebar />
            <main className="rf-scroll rf-main relative min-w-0 flex-1 overflow-y-auto">
              {/* Keyed by path: crossfades on a page change only, never on in-page refreshes. */}
              <ViewTransition key={pathname} enter="rf-page" exit="rf-page" update="none" default="none">
                <div>{children}</div>
              </ViewTransition>
            </main>
            <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} />
          </div>
        </div>
        <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      </ToastProvider>
    </ShellContext.Provider>
  );
}
