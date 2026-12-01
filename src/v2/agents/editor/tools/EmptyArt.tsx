import { Check, CircleAlert, Loader2, Phone, X } from "lucide-react";

/** The faded checklist card above "Let your agent take action". */
export function ChecklistArt() {
  return (
    <div aria-hidden className="relative mx-auto h-[6.25rem] w-[10rem] rounded-xl border border-rf-line bg-gradient-to-b from-rf-card to-rf-panel px-4 py-3 [mask-image:linear-gradient(to_bottom,black_40%,transparent)]">
      {[0.62, 0.38, 0.3].map((w, i) => (
        <div key={i} className="mb-2.5 flex items-center gap-2">
          <span className={`flex size-3.5 items-center justify-center rounded-full ${i === 2 ? "border border-rf-line-strong" : "bg-rf-subtle/70"}`}>
            {i === 0 && <Check className="size-2.5 text-white" strokeWidth={3} />}
            {i === 1 && <X className="size-2.5 text-white" strokeWidth={3} />}
          </span>
          <span className="h-2 rounded-full bg-rf-pill-hover" style={{ width: `${w * 100}%` }} />
        </div>
      ))}
    </div>
  );
}

/** The test-suite illustration above "Know if your agent works". */
export function TestsArt() {
  const rows = [
    { tone: "text-rf-good", icon: <Check className="size-2.5" strokeWidth={3} /> },
    { tone: "text-rf-bad", icon: <CircleAlert className="size-2.5" /> },
    { tone: "text-rf-good", icon: <Check className="size-2.5" strokeWidth={3} />, lit: true },
    { tone: "text-rf-muted", icon: <Loader2 className="size-2.5 animate-rf-spin-slow" /> },
    { tone: "text-rf-bad", icon: <CircleAlert className="size-2.5" /> },
  ];
  return (
    <div aria-hidden className="relative mx-auto h-[13.125rem] w-[18.75rem]">
      <div className="absolute left-4 top-4 w-[10.625rem] -rotate-3 rounded-xl border border-rf-line bg-rf-card p-3 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.18)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="size-3 rounded-full bg-rf-pill-hover" />
          <span className="h-2 w-16 rounded-full bg-rf-pill-hover" />
          <span className="ml-auto h-1.5 w-4 rounded-full bg-rf-good-soft" />
          <span className="h-1.5 w-4 rounded-full bg-rf-bad-soft" />
        </div>
        {rows.map((r, i) => (
          <div key={i} className={`mb-2 flex items-center gap-2 rounded-md px-1 py-1 ${r.lit ? "bg-rf-good-soft/60" : ""}`}>
            <span className={r.tone}>{r.icon}</span>
            <span className="h-1.5 flex-1 rounded-full bg-rf-pill" />
          </div>
        ))}
      </div>
      <div className="absolute right-6 top-12 w-[8.125rem] rotate-2 rounded-xl border border-rf-line bg-rf-card p-3 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.22)]">
        <div className="mb-2 flex items-center gap-1.5">
          <span className="flex size-4 items-center justify-center rounded-full bg-rf-pill">
            <Phone className="size-2.5 text-rf-muted" />
          </span>
          {[3, 6, 4, 8, 5, 7, 3, 5].map((h, i) => (
            <span key={i} className="w-[0.125rem] rounded-full bg-rf-subtle" style={{ height: h + 2 }} />
          ))}
        </div>
        <span className="mb-1.5 block h-2 w-14 rounded-full bg-rf-pill" />
        <span className="mb-2 ml-auto block h-2.5 w-14 rounded-full bg-rf-ink" />
        <span className="mb-2 block h-2 w-12 rounded-full bg-rf-pill" />
        <div className="space-y-1 border-t border-rf-line pt-1.5">
          {[true, true, false].map((ok, i) => (
            <div key={i} className="flex items-center gap-1.5">
              {ok ? <Check className="size-2.5 text-rf-good" /> : <X className="size-2.5 text-rf-bad" />}
              <span className="h-1.5 flex-1 rounded-full bg-rf-pill" />
            </div>
          ))}
        </div>
      </div>
      <span className="absolute right-2 top-9 flex size-6 items-center justify-center rounded-full border border-rf-line bg-rf-card">
        <Loader2 className="size-3.5 animate-rf-spin-slow text-rf-good" />
      </span>
    </div>
  );
}
