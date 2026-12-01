import type { Transition, Variants } from "motion/react";

/** Motion timings read from the reference recording (sampled at 30 fps). */
export const ease = {
  // Tooltips, hovers, menus: ~150 ms.
  fast: { duration: 0.15, ease: [0.2, 0, 0, 1] } satisfies Transition,
  // Dialogs, panels: ~220 ms with a soft landing.
  soft: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } satisfies Transition,
  // Sidebar width: ~100-120 ms, no bounce.
  panel: { duration: 0.12, ease: [0.4, 0, 0.2, 1] } satisfies Transition,
};

export const spring = {
  // Sliding active pill in tabs and nav.
  pill: { type: "spring", stiffness: 420, damping: 36, mass: 0.8 } satisfies Transition,
  // Press feedback.
  press: { type: "spring", stiffness: 500, damping: 30, mass: 0.5 } satisfies Transition,
};

/**
 * Page sections settle upward one after another when a page opens. No opacity: content is never
 * invisible (no blank frame before hydration); the page-level view transition does the fade.
 */
export const rise: Variants = {
  hidden: { y: 10 },
  show: (i: number = 0) => ({ y: 0, transition: { ...ease.soft, duration: 0.34, delay: i * 0.035 } }),
};

export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 6 },
  show: { opacity: 1, scale: 1, y: 0, transition: ease.soft },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: ease.fast },
};
