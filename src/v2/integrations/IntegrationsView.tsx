"use client";

import { CalendarDays, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { rise } from "../motion";
import { PageBody, PageHeader } from "../shell/PageHeader";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/Dialog";
import { GoogleCalendar, type CalendarSummary } from "@/components/integrations/GoogleCalendar";
import { AdLinkBuilder } from "@/components/owner/AdLinkBuilder";
import { MetaLeadAds, type MetaPageSummary } from "@/components/owner/MetaLeadAds";
import { StatusPill } from "../deploy/kit/Table";
import { NATIVE } from "./catalog";

type Notice = { tone: "good" | "bad"; text: string } | null;

export type IntegrationsProps = {
  canManage: boolean;
  whatsapp: string;
  calendar: { configured: boolean; initial: CalendarSummary | null; notice: Notice };
  meta: { configured: boolean; pages: MetaPageSummary[]; notice: Notice; formUrl: string };
};

function Row({ icon: Icon, tint, name, description, status, onClick, index }: { icon: LucideIcon; tint: string; name: string; description: string; status?: ReactNode; onClick: () => void; index: number }) {
  return (
    <motion.button variants={rise} initial="hidden" animate="show" custom={index} type="button" onClick={onClick} className="group flex min-w-0 items-center gap-4 rounded-2xl p-1.5 text-left transition-colors hover:bg-rf-tile">
      <span className="grid size-14 shrink-0 place-items-center rounded-xl border border-rf-line bg-rf-tile transition-transform duration-200 group-hover:scale-[1.04]">
        <Icon className={cn("size-6", tint)} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[0.875rem] font-medium">
          {name}
          {status}
        </span>
        <span className="block truncate text-[0.8438rem] text-rf-muted">{description}</span>
      </span>
    </motion.button>
  );
}

/** The banner: "Connect your tools", with three tool marks fanned out at its right. */
function Hero() {
  const marks = [NATIVE.whatsapp, NATIVE.calendar, NATIVE.meta];
  return (
    <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="relative overflow-hidden rounded-2xl bg-[radial-gradient(120%_140%_at_85%_20%,#9db6ff_0%,#3d6df0_35%,#1d4fd8_60%,#13307f_100%)] px-8 py-9 text-white">
      <span aria-hidden className="absolute -left-20 top-0 h-full w-2/3 bg-[radial-gradient(closest-side,rgb(255_255_255/0.14),transparent)]" />
      <h2 className="relative text-[1.625rem] font-medium tracking-[-0.015em]">Connect your tools</h2>
      <p className="relative mt-1.5 max-w-[18.75rem] text-[0.875rem] leading-snug text-white/85">Let your voice agents book calls, take payments and answer support.</p>
      <div className="absolute right-10 top-1/2 flex -translate-y-1/2">
        {marks.map((t, i) => (
          <motion.span
            key={t.name}
            initial={{ opacity: 0, y: 10, rotate: 0 }}
            animate={{ opacity: 1, y: 0, rotate: (i - 1) * 6 }}
            transition={{ delay: 0.15 + i * 0.07, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="-ml-3 grid size-[4.25rem] place-items-center rounded-2xl bg-white shadow-[0_10px_24px_-10px_rgb(0_0_0/0.4)] first:ml-0"
          >
            <t.icon className={cn("size-8", t.tint)} strokeWidth={1.8} />
          </motion.span>
        ))}
      </div>
    </motion.div>
  );
}

/** Integrations: the banner, then RepeatFree's working integrations. */
export function IntegrationsView({ canManage, whatsapp, calendar, meta }: IntegrationsProps) {
  const router = useRouter();
  const [open, setOpen] = useState<"calendar" | "meta" | null>(calendar.notice ? "calendar" : meta.notice ? "meta" : null);

  const connected = (text: string) => (/connected/i.test(text) && !/not/i.test(text) ? <StatusPill tone="good">Connected</StatusPill> : null);
  const calendarStatus = calendar.initial ? (calendar.initial.last_error ? "needs reconnecting" : "connected") : "not set up";
  const metaStatus = meta.pages.length ? "connected" : "not set up";

  return (
    <>
      <PageHeader title="Integrations" />
      <PageBody className="space-y-8">
        <Hero />
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <Row index={1} {...NATIVE.whatsapp} status={connected(whatsapp)} onClick={() => router.push("/dashboard/integrations/whatsapp")} />
          <Row index={2} {...NATIVE.calendar} status={connected(calendarStatus)} onClick={() => setOpen("calendar")} />
          <Row index={3} {...NATIVE.meta} status={connected(metaStatus)} onClick={() => setOpen("meta")} />
        </div>
      </PageBody>

      <Dialog open={open === "calendar"} onClose={() => setOpen(null)} title={<span className="flex items-center gap-2"><CalendarDays className="size-4 text-rf-brand" /> Google Calendar</span>} description="Visits your agent books on calls go straight into your calendar." width="max-w-[35rem]">
        <GoogleCalendar configured={calendar.configured} canManage={canManage} initial={calendar.initial} notice={calendar.notice} />
      </Dialog>
      <Dialog open={open === "meta"} onClose={() => setOpen(null)} title="Facebook & Instagram lead ads" description="When someone fills the form in your ad, your agent calls them straight away." width="max-w-[38.75rem]">
        <div className="space-y-6">
          <MetaLeadAds configured={meta.configured} canManage={canManage} initialPages={meta.pages} notice={meta.notice} />
          <div className="border-t border-rf-line pt-5">
            <p className="mb-2 text-[0.8125rem] font-medium">Ad links</p>
            <AdLinkBuilder formUrl={meta.formUrl} />
          </div>
        </div>
      </Dialog>
    </>
  );
}
