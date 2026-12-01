import { COMPANY_NAME } from "@/landing/content";

/**
 * The company's name in running text: black, over a stroke of Enviguide's lime like a highlighter,
 * since lime itself is unreadable as text on white.
 */
export function CompanyName() {
  return (
    <span className="bg-[linear-gradient(transparent_55%,var(--lp-company)_55%,var(--lp-company)_92%,transparent_92%)] px-[0.1em] text-(--lp-company-ink)">
      {COMPANY_NAME}
    </span>
  );
}
