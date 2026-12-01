import type { Metadata } from "next";
import localFont from "next/font/local";
import { Manrope, Source_Serif_4 } from "next/font/google";
import { Agentation } from "agentation";

import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { InlineScript } from "@/components/ui/InlineScript";
import { ThemeSync } from "@/components/ui/ThemeSwitch";
import { SITE_NAME } from "@/landing/content";
import { THEME_SCRIPT } from "@/lib/theme";

import "./globals.css";

// The dashboard's faces. Not preloaded, because a preload here fetches them on every page, and the
// landing page (Inter, src/landing) never uses them; the dashboard still loads them as its text needs them.
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  preload: false,
});

// ui-v2's face: Season Sans, the reference design's typeface (trial files, from the user's machine).
const season = localFont({
  variable: "--font-season",
  display: "swap",
  src: [
    { path: "./fonts/season/SeasonSans-TRIAL-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/season/SeasonSans-TRIAL-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/season/SeasonSans-TRIAL-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/season/SeasonSans-TRIAL-Bold.ttf", weight: "700", style: "normal" },
  ],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  weight: ["600", "700"],
  preload: false,
});

export const metadata: Metadata = {
  // Link previews (WhatsApp, X) need the picture's full address. Vercel filled it in itself; on our
  // own server Next would write http://localhost:3000. The build reads APP_PUBLIC_URL from deploy/.env.
  metadataBase: new URL(process.env.APP_PUBLIC_URL?.trim() || "https://repeatfree.in"),
  title: SITE_NAME,
  description:
    "Build, train and run AI voice agents that call your leads for you.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The theme script sets data-theme on <html> before React hydrates, hence suppressHydrationWarning.
    <html
      lang="en"
      className={`${manrope.variable} ${sourceSerif.variable} ${season.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Runs while the HTML is parsed, so the saved theme is on before the first paint. */}
        <InlineScript html={THEME_SCRIPT} />
      </head>
      {/* Extensions inject attributes into body before hydration; suppression is one level deep only */}
      <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
        <ThemeSync />
        <ConfirmProvider>{children}</ConfirmProvider>
        {/* Agentation: click-to-annotate toolbar whose notes reach Claude Code through the agentation
            MCP server on port 4747. Dev only; production builds drop it. */}
        {process.env.NODE_ENV === "development" && <Agentation endpoint="http://localhost:4747" />}
      </body>
    </html>
  );
}
