import { CONTACT, FAQS } from "@/landing/content";
import { Badge } from "@/landing/ui/Badge";
import { LogoMark } from "@/landing/ui/LogoMark";

/** A hairline with the logo mark in the middle; it frames the FAQ above and below. */
function MarkDivider({ className = "" }: { className?: string }) {
  return (
    <div className={`mx-auto flex max-w-[1150px] items-center gap-5 ${className}`}>
      <div className="h-px flex-1 bg-(--lp-line)" />
      <LogoMark />
      <div className="h-px flex-1 bg-(--lp-line)" />
    </div>
  );
}

export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-[1200px] px-(--lp-gutter) pt-[clamp(64px,9vw,110px)]">
      <MarkDivider />

      <div className="mt-[clamp(56px,9vw,110px)] text-center">
        <Badge>Common Questions</Badge>
        <h2 className="mx-auto mt-5 max-w-[640px] text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
          Good questions. Straight answers.
        </h2>
        <p className="mt-5 text-[clamp(16px,1.6vw,18px)] leading-[1.65] text-(--lp-body)">
          Anything else, write to{" "}
          <a href={`mailto:${CONTACT}`} className="text-(--lp-brand) hover:text-(--lp-link-hover)">
            {CONTACT}
          </a>
          .
        </p>
      </div>

      <div className="mx-auto mt-[clamp(36px,6vw,60px)] flex max-w-[780px] flex-col gap-3.5">
        {FAQS.map((faq, i) => (
          // <details> keeps the accordion working without JavaScript; the shared name keeps one answer open at a time.
          <details
            key={faq.q}
            name="faq"
            open={i === 0}
            className="group rounded-2xl bg-(--lp-wash) shadow-[inset_0_-1px_0_rgb(0_0_0/0.04)]"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-5 px-[clamp(16px,4vw,24px)] py-5 text-[clamp(16px,1.8vw,18px)] text-(--lp-text-soft) transition-opacity hover:opacity-75 [&::-webkit-details-marker]:hidden">
              {faq.q}
              <span className="flex-none text-xl leading-none transition-transform duration-200 group-open:rotate-90" aria-hidden>
                ›
              </span>
            </summary>
            <p className="pb-6 pl-[clamp(16px,4vw,24px)] pr-[clamp(20px,7vw,60px)] text-base leading-[1.7] text-(--lp-muted)">{faq.a}</p>
          </details>
        ))}
      </div>

      <MarkDivider className="mt-[clamp(56px,9vw,110px)]" />
    </section>
  );
}
