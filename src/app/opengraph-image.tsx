import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { COMPANY_NAME, SITE_NAME } from "@/landing/content";

/**
 * The picture shown when someone shares the site on WhatsApp, LinkedIn or X: the hero's blue, the
 * name and the headline. Drawn once at build time, in next/og's bundled font (Geist) so the build
 * needs no font download. Pages under this one without their own image share it.
 */

export const alt = `${SITE_NAME} by ${COMPANY_NAME}: AI voice agents that speak to your customers 24/7`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BAR_HEIGHTS = [26, 46, 33, 20];

/** Enviguide's logo from enviguide.com, read once when the image is drawn. */
const ENVIGUIDE_LOGO = `data:image/png;base64,${await readFile(join(process.cwd(), "public/landing/enviguide-logo.png"), "base64")}`;

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          color: "#fff",
          backgroundImage: "linear-gradient(160deg, #1b52d6 0%, #2f6ddc 45%, #5a97e4 80%, #8bbcee 100%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              background: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            {BAR_HEIGHTS.map((h, i) => (
              <div key={i} style={{ width: 8, height: h, borderRadius: 4, background: "#1f4ef0" }} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 52, letterSpacing: "-0.03em", lineHeight: 1 }}>{SITE_NAME}</div>
            {/* Signed by Enviguide's own logo, on white since its wordmark is black. */}
            <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 14, fontSize: 24 }}>
              <div style={{ opacity: 0.85 }}>by</div>
              <div style={{ display: "flex", padding: "9px 18px", borderRadius: 999, background: "#fff" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws a plain img; next/image has no place here. */}
                <img src={ENVIGUIDE_LOGO} alt={COMPANY_NAME} width={127} height={28} />
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, lineHeight: 1.06, letterSpacing: "-0.04em", maxWidth: 980 }}>
            AI voice agents that speak to your customers 24/7.
          </div>
          <div style={{ marginTop: 28, fontSize: 32, opacity: 0.92 }}>
            In Telugu and every other Indian language, replying in under a second.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
