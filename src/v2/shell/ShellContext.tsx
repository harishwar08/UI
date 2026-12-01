"use client";

import { createContext, useContext } from "react";

export type ShellState = {
  collapsed: boolean;
  toggleCollapsed: () => void;
  openSearch: () => void;
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
  businessName: string;
  email: string;
  userName: string | null;
  credits: number | null;
};

export const ShellContext = createContext<ShellState | null>(null);

export function useShell(): ShellState {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("useShell must be used inside <Shell>");
  return shell;
}
