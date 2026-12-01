import { USE_CASES } from "@/landing/content";
import { SetupRequestButton } from "@/landing/setup-request/SetupRequestDialog";
import { Badge } from "@/landing/ui/Badge";

const CARD = "flex flex-col gap-2.5 rounded-[14px] border p-[clamp(20px,2.4vw,26px)]";

export function UseCases() {
  return (
    <section id="use-cases" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(76px,11vw,160px)]">
      <div className="mx-auto max-w-[820px] text-center">
        <Badge>Use Cases</Badge>
        <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
          Built for every business that runs on phone calls.
        </h2>
      </div>

      {/* Five across on a desktop, so the nine businesses and "yours" fill two rows. */}
      <ul className="mt-[clamp(40px,6vw,72px)] grid gap-[clamp(10px,1.2vw,14px)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))]">
        {USE_CASES.map((useCase) => (
          <li key={useCase.title} className={`${CARD} border-(--lp-line) bg-white`}>
            <h3 className="text-[clamp(17px,1.4vw,19px)] font-medium tracking-[-0.01em]">{useCase.title}</h3>
            <p className="text-[15px] leading-[1.6] text-(--lp-muted)">{useCase.description}</p>
          </li>
        ))}
        <li className={`${CARD} border-transparent bg-(--lp-brand-tint)`}>
          <h3 className="text-[clamp(17px,1.4vw,19px)] font-medium tracking-[-0.01em]">And yours</h3>
          <p className="text-[15px] leading-[1.6] text-(--lp-muted)">
            If your customers call you, or you call them, an agent can take those calls.
          </p>
          <SetupRequestButton className="mt-auto cursor-pointer self-start pt-1 text-left text-[15px] font-medium text-(--lp-brand) hover:text-(--lp-link-hover)">
            Tell us about it <span className="text-sm" aria-hidden>›</span>
          </SetupRequestButton>
        </li>
      </ul>
    </section>
  );
}
