"use client";

import Image from "next/image";
import { useRef, type ReactNode } from "react";

import hyderabad from "./hyderabad.webp";

/** How far the picture drifts toward the cursor at the panel's edge, in px. The 1.06 scale leaves it room. */
const DRIFT = 18;

/**
 * The pixel-art Hyderabad beside the sign-in forms (Charminar, Golconda Fort, the Qutb Shahi tombs, the Buddha
 * in Hussain Sagar, HITEC City; generated with Gemini). It drifts a little after the mouse as it moves over the
 * panel and eases back when it leaves; it holds still for reduced motion and for touch. children sit on top.
 */
export function HyderabadPanel({ children }: { children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);

  function drift(event: React.PointerEvent<HTMLDivElement>) {
    const el = panel.current;
    if (!el || event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = el.getBoundingClientRect();
    // -1 to 1 across the panel, 0 at its centre.
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = ((event.clientY - box.top) / box.height) * 2 - 1;
    el.style.setProperty("--drift-x", `${(x * DRIFT).toFixed(1)}px`);
    el.style.setProperty("--drift-y", `${(y * DRIFT).toFixed(1)}px`);
  }

  function settle() {
    panel.current?.style.setProperty("--drift-x", "0px");
    panel.current?.style.setProperty("--drift-y", "0px");
  }

  return (
    <div
      ref={panel}
      onPointerMove={drift}
      onPointerLeave={settle}
      className="relative flex-1 overflow-hidden rounded-md bg-[#8fcbf4] [--drift-x:0px] [--drift-y:0px]"
    >
      {/* Lazy, the default: phones never show the panel, so they never fetch the picture. */}
      <Image
        src={hyderabad}
        alt=""
        fill
        sizes="50vw"
        placeholder="blur"
        className="translate-x-(--drift-x) translate-y-(--drift-y) scale-[1.06] object-cover object-bottom transition-transform duration-700 ease-out"
      />
      {children}
    </div>
  );
}
