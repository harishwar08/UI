import type { Metadata, Viewport } from "next";

import { COMPANY_NAME, SITE_NAME } from "@/landing/content";
import { LandingPage } from "@/landing/LandingPage";

const TITLE = `${SITE_NAME} by ${COMPANY_NAME} · Telugu voice agents`;
const DESCRIPTION =
  "Voice agents that answer and place phone calls in Telugu and every other Indian language, and reply in under a second.";

// The landing page and everything it uses live in src/landing (see its README); this file only serves it at "/".
// The link preview's picture is opengraph-image.tsx beside this file.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: SITE_NAME, type: "website", locale: "en_IN" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = {
  // Phones tint their address bar to the top of the hero.
  themeColor: "#1b52d6",
  // On Android the keyboard shrinks the page instead of covering it, so Priya's chat and the demo
  // call form (both sized to the screen's height) stay above it while the visitor types.
  interactiveWidget: "resizes-content",
};

export default function HomePage() {
  return <LandingPage />;
}
