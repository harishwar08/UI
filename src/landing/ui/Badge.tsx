import type { ReactNode } from "react";

const VARIANTS = {
  light: "bg-(--lp-wash-alt) font-medium",
  onDark: "border border-white/25 bg-white/14 font-semibold text-white",
  onHero: "border border-white/45 bg-white/22 font-semibold text-white",
  solid: "bg-white font-medium text-(--lp-text)",
};

/** The small pill that labels every section. */
export function Badge({
  children,
  variant = "light",
  className = "",
}: {
  children: ReactNode;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  return (
    <div className={`inline-flex whitespace-nowrap rounded-full px-3.5 py-1.5 text-[15px] ${VARIANTS[variant]} ${className}`}>
      {children}
    </div>
  );
}
