/**
 * A row of bars that stands for a recording. The heights come from the theme's sin·cos formula,
 * so the server and the browser draw the same bars. Bars up to `played` are brand blue.
 */
export function Waveform({
  bars,
  height,
  seed = 0,
  played = 1,
  animate = false,
}: {
  bars: number;
  height: number;
  seed?: number;
  /** The share of the bars already played, 0 to 1. */
  played?: number;
  animate?: boolean;
}) {
  return (
    // 48 bars at a 3px gap is mostly gap once the card is phone-width.
    <div className="flex w-full items-center gap-0.5 min-[521px]:gap-[3px]" style={{ height }} aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const amp = 0.25 + 0.75 * Math.abs(Math.sin((i + seed) * 0.5) * Math.cos((i + seed) * 0.17));
        return (
          <span
            key={i}
            className={`max-w-1 flex-1 rounded ${i / bars <= played ? "bg-(--lp-brand)" : "bg-(--lp-wave-idle)"} ${animate ? "lp-wave" : ""}`}
            style={{
              // Fixed to 2 decimals: React's server render rounds raw floats differently from the browser.
              height: `${(height * amp).toFixed(2)}px`,
              animationDuration: animate ? `${0.8 + (i % 5) * 0.15}s` : undefined,
              animationDelay: animate ? `${(i * 0.05).toFixed(2)}s` : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
