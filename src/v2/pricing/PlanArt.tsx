import { useId } from "react";

/**
 * A plan card's header art: the reference's woven patchwork of fine grey textures, with one more
 * coloured block per tier rising from the bottom. The colours are RepeatFree blues.
 */

const COLS = 6;
const ROWS = 3;
const W = 280;
const H = 120;
const CW = W / COLS;
const CH = H / ROWS;

const PATTERNS = ["hatch", "cross", "vlines", "hlines", "dots", "grid"] as const;
type Block = { col: number; rows: number; color: string; dark?: boolean };

const NAVY = "#1e2a5a";
const BLUE = "#1d4fd8";
const SKY = "#5b8def";

/** Which blocks each tier adds, left to right; 0 = Pay As You Go. */
const BLOCKS: Block[][] = [
  [],
  [{ col: 0, rows: 1, color: NAVY }],
  [{ col: 0, rows: 1, color: NAVY }, { col: 2, rows: 1.45, color: BLUE }],
  [{ col: 0, rows: 1, color: NAVY }, { col: 2, rows: 1.45, color: BLUE }, { col: 4, rows: 2.3, color: SKY }],
  [{ col: 0, rows: 1, color: NAVY }, { col: 2, rows: 1.45, color: BLUE }, { col: 4, rows: 2.3, color: SKY }, { col: 5, rows: 2.8, color: NAVY }],
];

function Patterns({ id }: { id: string }) {
  const stroke = { stroke: "#c3c6cd", strokeWidth: 0.7 };
  return (
    <defs>
      <pattern id={`${id}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="5" {...stroke} />
      </pattern>
      <pattern id={`${id}-cross`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 3h6M3 0v6" {...stroke} fill="none" />
      </pattern>
      <pattern id={`${id}-vlines`} width="3" height="3" patternUnits="userSpaceOnUse">
        <line x1="1" y1="0" x2="1" y2="3" {...stroke} />
      </pattern>
      <pattern id={`${id}-hlines`} width="3" height="3" patternUnits="userSpaceOnUse">
        <line x1="0" y1="1" x2="3" y2="1" {...stroke} />
      </pattern>
      <pattern id={`${id}-dots`} width="3.5" height="3.5" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="0.8" fill="#c3c6cd" />
      </pattern>
      <pattern id={`${id}-grid`} width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 0h4v4" {...stroke} fill="none" />
      </pattern>
      <pattern id={`${id}-weave`} width="3" height="3" patternUnits="userSpaceOnUse">
        <rect width="1.6" height="1.6" fill="#ffffff" opacity="0.35" />
      </pattern>
    </defs>
  );
}

export function PlanArt({ tier }: { tier: number }) {
  const id = useId().replace(/:/g, "");
  const blocks = BLOCKS[Math.min(tier, BLOCKS.length - 1)] ?? [];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden className="block h-[7.5rem] w-full bg-[#f4f5f7]">
      <Patterns id={id} />
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        // A fixed shuffle, so the same plan always gets the same patchwork.
        const kind = PATTERNS[(i * 7 + row * 3 + tier) % PATTERNS.length];
        return <rect key={i} x={col * CW} y={row * CH} width={CW} height={CH} fill={`url(#${id}-${kind})`} />;
      })}
      {blocks.map((b, i) => {
        const height = b.rows * CH;
        return (
          <g key={i}>
            <rect x={b.col * CW + 1} y={H - height} width={CW - 2} height={height} fill={b.color} />
            <rect x={b.col * CW + 1} y={H - height} width={CW - 2} height={height} fill={`url(#${id}-weave)`} />
            <rect x={b.col * CW + CW / 2 - 8} y={H - height + 3} width="16" height="7" fill="#111111" opacity="0.85" />
          </g>
        );
      })}
    </svg>
  );
}
