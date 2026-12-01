"use client";

/**
 * An inline script that runs as the browser parses the server's HTML, before the first paint. In the
 * browser it renders as text/plain, so React doesn't warn about rendering a script tag (it would
 * never run there anyway); suppressHydrationWarning covers that type difference. The pattern from
 * Next's "Preventing flash before hydration" guide.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
