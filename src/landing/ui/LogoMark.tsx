const BARS = [
  { height: 8, className: "lp-logo-bar-0" },
  { height: 14, className: "lp-logo-bar-1" },
  { height: 10, className: "lp-logo-bar-2" },
  { height: 6, className: "lp-logo-bar-3" },
];

/** The round waveform mark, beside the name in the header and between the FAQ's rules. */
export function LogoMark({ animate = true, className = "" }: { animate?: boolean; className?: string }) {
  return (
    <span
      className={`relative flex h-[30px] w-[30px] flex-none items-center justify-center gap-0.5 rounded-full bg-(--lp-brand) shadow-[0_2px_8px_rgb(31_78_240/0.28)] transition-all duration-300 ${className}`}
      aria-hidden
    >
      {BARS.map((bar, i) => (
        <span
          key={i}
          className={`w-[2.5px] rounded-[2px] bg-white will-change-transform ${animate ? bar.className : ""}`}
          style={{ height: bar.height }}
        />
      ))}
    </span>
  );
}
