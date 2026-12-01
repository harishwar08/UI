/**
 * A signal running along a line: a soft tail with a bright head, their lengths a share of the line
 * (pathLength 1). Drawn on the hero's circuit lines and the footer's sign-off. Kept in step with
 * .lp-circuit-tail and -head in globals.css.
 */
export const SIGNAL = [
  { dash: 0.22, width: 1.5, opacity: 0.45, className: "lp-circuit-tail" },
  { dash: 0.04, width: 2, opacity: 1, className: "lp-circuit-head" },
];
