import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ui-v2 sits inside the main app, which has its own lockfile; pin the root here so Next.js
  // builds this copy and not the parent.
  turbopack: { root: path.resolve(__dirname) },
  outputFileTracingRoot: path.resolve(__dirname),
  // Our own server (deploy/) runs the small standalone build, which carries only the files it
  // needs; the Docker build sets NEXT_STANDALONE. Vercel builds as before.
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  // The dev-only badge sits bottom-left by default, on top of the sidebar's name and Sign out.
  devIndicators: { position: "bottom-right" },
  // Embeddings come from the Hugging Face API (HUGGINGFACE_API_KEY). The local ONNX model
  // is only a fallback, and its packages (~275 MB) would push serverless functions past
  // Vercel's 250 MB limit, so they are left out of deployments; without them the fallback
  // degrades to a hash vector instead of failing (see src/lib/rag/embeddings.ts).
  outputFileTracingExcludes: {
    "/*": [
      "node_modules/@xenova/transformers/**",
      "node_modules/onnxruntime-node/**",
      "node_modules/onnxruntime-web/**",
    ],
  },
  // Production answers on one address, APP_PUBLIC_URL (https://repeatfree.in): the landing page at
  // "/" and the platform behind it. A page opened on any other host (old getaiemployee.vercel.app
  // links, a deployment URL) moves there with its query. /api stays put, because Cartesia's webhook,
  // the scheduler's tick and WhatsApp may still call the old address, and so does /_next, so a tab
  // left open there can finish loading. Temporary, so no browser caches the move for good.
  async redirects() {
    const site = process.env.APP_PUBLIC_URL?.trim();
    if (process.env.VERCEL_ENV !== "production" || !site) return [];
    const { origin, host } = new URL(site);
    return [
      {
        source: "/:path((?!api/|_next/).*)",
        missing: [{ type: "host", value: host.replaceAll(".", "\\.") }],
        destination: `${origin}/:path`,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
