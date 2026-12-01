import type { LucideIcon } from "lucide-react";

import { cn } from "./cn";

// Muted tints so many agents side by side stay calm; RepeatFree blue leads.
const TINTS = [
  "bg-[#e8eefd] text-[#1d4fd8]",
  "bg-[#e7f5ec] text-[#1f8a4c]",
  "bg-[#fdf3e2] text-[#a76100]",
  "bg-[#f3e9fb] text-[#7a3db8]",
  "bg-[#fdecea] text-[#c2312b]",
  "bg-[#e6f4f6] text-[#0f7285]",
];

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function tintFor(seed: string): string {
  return TINTS[hash(seed) % TINTS.length]!;
}

/** An agent's round mark: its first letter on a tint picked from its id. */
export function AgentAvatar({ seed, name, size = "md" }: { seed: string; name: string; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-6 text-[0.6875rem]", md: "size-8 text-[0.8125rem]", lg: "size-10 text-[0.9375rem]" };
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", sizes[size], tintFor(seed))}>
      {name.trim().charAt(0).toUpperCase() || "A"}
    </span>
  );
}

/** A template's or tool's square mark: an icon on a soft tint. */
export function IconTile({ icon: Icon, tint, size = "md" }: { icon: LucideIcon; tint: string; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-7 rounded-lg [&>svg]:size-3.5", md: "size-9 rounded-xl [&>svg]:size-[1.125rem]", lg: "size-11 rounded-xl [&>svg]:size-5" };
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", sizes[size], tint)}>
      <Icon strokeWidth={1.9} />
    </span>
  );
}
