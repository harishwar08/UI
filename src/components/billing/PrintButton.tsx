"use client";

/** Opens the browser's print dialog, where a receipt can also be saved as a PDF. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent print:hidden"
    >
      Print or save as PDF
    </button>
  );
}
