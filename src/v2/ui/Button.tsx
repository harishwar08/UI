"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "brand" | "brandSoft" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // Black pill: the reference's main action.
  primary: "bg-rf-ink text-white hover:bg-black disabled:bg-rf-subtle disabled:text-white",
  // Grey pill: "Ask ..." and secondary actions.
  secondary: "bg-rf-pill text-rf-ink hover:bg-rf-pill-hover disabled:text-rf-subtle",
  ghost: "text-rf-ink-2 hover:bg-rf-pill disabled:text-rf-subtle",
  outline: "border border-rf-line bg-rf-card text-rf-ink hover:bg-rf-tile disabled:text-rf-subtle",
  // RepeatFree highlights, where the reference used its own brand colour.
  brand: "bg-rf-brand text-white hover:bg-rf-brand-hover disabled:opacity-50",
  brandSoft: "bg-rf-brand-soft text-rf-brand hover:bg-[#dde6fc] disabled:opacity-50",
  danger: "bg-rf-bad-soft text-rf-bad hover:bg-[#fbdcd9] disabled:opacity-50",
};

const SIZES: Record<Size, string> = {
  sm: "h-7 gap-1.5 px-3 text-[0.7813rem]",
  md: "h-8 gap-1.5 px-3.5 text-[0.8125rem]",
  lg: "h-9 gap-2 px-4 text-[0.8438rem]",
};

const BASE =
  "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-medium " +
  "transition-[background-color,color,transform] duration-150 active:scale-[0.97] disabled:pointer-events-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rf-brand/60";

type Common = { variant?: Variant; size?: Size; icon?: ReactNode; iconRight?: ReactNode };

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], extra);
}

export function Button({ variant, size, icon, iconRight, className, children, type = "button", ...rest }: Common & ComponentProps<"button">) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
      {iconRight}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, iconRight, className, children, ...rest }: Common & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
      {iconRight}
    </Link>
  );
}

/** A round icon-only button, as the "..." menu and panel toggles in the reference. */
export function IconButton({ label, className, children, type = "button", ...rest }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-rf-ink-2 transition-colors duration-150 hover:bg-rf-pill active:scale-95",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rf-brand/60",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
