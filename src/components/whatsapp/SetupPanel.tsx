import Link from "next/link";

import type { CampaignSetupData } from "@/components/whatsapp/CampaignSetup";
import { ConnectWhatsApp, type ConnectedNumber } from "@/components/whatsapp/ConnectWhatsApp";
import { TemplateCheckButton, WhatsAppSettingsForm } from "@/components/whatsapp/SetupControls";
import type { WhatsAppProviderId, WhatsAppTemplate } from "@/lib/database.types";
import type { WhatsAppSetup } from "@/lib/data/whatsapp";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import type { SetupState } from "@/lib/whatsapp/setup-state";
import type { WhatsAppCampaign } from "@/lib/whatsapp/settings";
import { FOLLOWUP_TEMPLATES } from "@/lib/whatsapp/templates";

const TEMPLATE_LABEL: Record<string, string> = {
  [FOLLOWUP_TEMPLATES.image.name]: "Photo message",
  [FOLLOWUP_TEMPLATES.document.name]: "Brochure message",
};
const LANGUAGE_LABEL: Record<string, string> = { en: "English", te: "Telugu", hi: "Hindi" };
const STATUS_LABEL: Record<WhatsAppTemplate["status"], { text: string; style: string }> = {
  approved: { text: "Approved", style: "text-accent" },
  pending: { text: "In review", style: "text-muted" },
  rejected: { text: "Rejected", style: "text-danger" },
  paused: { text: "Paused by Meta", style: "text-danger" },
  disabled: { text: "Turned off by Meta", style: "text-danger" },
};
/** When the owner's own template goes, in a few words. */
function campaignTiming(campaign: WhatsAppCampaign): string {
  const after = campaign.afterCall ? (campaign.afterCallTo === "everyone" ? "after every answered call" : "after the call, to callers who ask") : null;
  return [campaign.duringCall ? "during the call" : null, after].filter(Boolean).join(", and ");
}

const HISTORY_LABEL: Record<NonNullable<NonNullable<WhatsAppSetup["sender"]>["history_sync_status"]>, string> = {
  requested: "Asked WhatsApp for your past chats; they arrive over the next few hours.",
  importing: "Bringing in your past chats",
  done: "Your past chats from the last 6 months are in Conversations.",
  declined: "You chose not to share past chats, so only new ones show here.",
  failed: "Your past chats couldn't be requested.",
};

function Step({
  number,
  done,
  title,
  description,
  children,
}: {
  number: number;
  done: boolean | null;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-4 rounded-2xl border border-border bg-surface p-5">
      <span
        aria-hidden
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
          done ? "bg-accent text-white" : "border border-border text-muted"
        }`}
      >
        {done ? "✓" : number}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {title}
            {done ? <span className="sr-only"> (done)</span> : null}
          </h3>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
        {children}
      </div>
    </li>
  );
}

type Props = {
  businessId: string;
  canManage: boolean;
  setup: WhatsAppSetup;
  state: SetupState;
  signup: { appId: string; configId: string; graphVersion: string } | null;
  campaignSetup: CampaignSetupData;
  initialProvider: WhatsAppProviderId | null;
};

/** Everything a business does once to have its AI employee send details on WhatsApp, in order. */
export function SetupPanel({ businessId, canManage, setup, state, signup, campaignSetup, initialProvider }: Props) {
  const { sender, templates, settings } = setup;
  const connected: ConnectedNumber | null = sender
    ? {
        displayPhone: sender.display_phone,
        verifiedName: sender.verified_name,
        onboardingType: sender.onboarding_type,
        provider: sender.provider,
        ownTemplate: sendsOwnTemplate(sender),
        problem: state.numberProblem,
      }
    : null;
  const viaAisensy = sender?.provider === "aisensy";
  // AiSensy, or Meta on the owner's token: it sends the owner's own template, and takes no replies here.
  const ownTemplate = Boolean(sender && sendsOwnTemplate(sender));
  const campaign = settings.campaign;
  const ownMetaAccount = sender && sender.onboarding_type !== "manual" && !viaAisensy;
  // A number on the owner's token has no account id saved, so WhatsApp Manager opens on its home page.
  const managerUrl = !ownMetaAccount
    ? null
    : ownTemplate
      ? "https://business.facebook.com/wa/manage/home/"
      : `https://business.facebook.com/wa/manage/home/?${new URLSearchParams({
          ...(sender.meta_business_id ? { business_id: sender.meta_business_id } : {}),
          waba_id: sender.waba_id,
        })}`;
  const byName = Object.keys(TEMPLATE_LABEL).map((name) => ({
    name,
    languages: templates
      .filter((t) => t.name === name)
      .sort((a, b) => (a.language === "en" ? -1 : b.language === "en" ? 1 : a.language.localeCompare(b.language))),
  }));
  let step = 0;

  return (
    <div className="space-y-4">
      {state.ready ? (
        <p className="rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent">
          {ownTemplate && campaign
            ? `WhatsApp is on. Your ${viaAisensy ? "AiSensy campaign" : "Meta template"} "${campaign.campaignName}" goes ${campaignTiming(campaign)}.`
            : "WhatsApp follow-ups are on. A caller who asks for details gets them on WhatsApp about a minute after the call."}
        </p>
      ) : null}

      <ol className="space-y-3">
        <Step
          number={++step}
          done={state.connected && !state.numberProblem}
          title="Connect your WhatsApp number"
          description="Messages go out from your own number, under your business's name."
        >
          <ConnectWhatsApp
            businessId={businessId}
            canManage={canManage}
            connected={connected}
            signup={signup}
            campaignSetup={campaignSetup}
            initialProvider={initialProvider}
          />
        </Step>

        {ownTemplate && !viaAisensy ? (
          <Step
            number={++step}
            done={state.templatesReady}
            title="Your approved template in Meta"
            description="WhatsApp only lets a business start a chat with a template Meta has approved. You make it in WhatsApp Manager and name it, with its language, in your Meta Cloud API setup above."
          >
            <p className="text-sm text-ink">
              {campaign ? (
                <>
                  Template <span className="font-semibold">{campaign.campaignName}</span> ({campaign.language}) · {campaign.variables.length} variable
                  {campaign.variables.length === 1 ? "" : "s"} · sends {campaignTiming(campaign)}
                </>
              ) : (
                <span className="text-muted">Not named yet.</span>
              )}
            </p>
          </Step>
        ) : viaAisensy ? (
          <Step
            number={++step}
            done={state.templatesReady}
            title="Your template and campaign in AiSensy"
            description="WhatsApp only lets a business start a chat with a template Meta has approved. You make it in AiSensy, wrap it in a Live API campaign, and name that campaign in your AiSensy setup above."
          >
            <p className="text-sm text-ink">
              {campaign ? (
                <>
                  Campaign <span className="font-semibold">{campaign.campaignName}</span> · {campaign.variables.length} variable
                  {campaign.variables.length === 1 ? "" : "s"} · sends {campaignTiming(campaign)}
                </>
              ) : (
                <span className="text-muted">Not named yet.</span>
              )}
            </p>
          </Step>
        ) : (
          <Step
            number={++step}
            done={state.templatesReady}
            title="Meta approves your first message"
            description="WhatsApp only lets a business start a chat with a message Meta has approved. Yours went for review when you connected; it usually takes a few minutes, sometimes a day."
          >
            {state.connected ? (
              <div className="space-y-2">
                {byName.map(({ name, languages }) => (
                  <p key={name} className="text-sm text-ink">
                    <span className="font-medium">{TEMPLATE_LABEL[name]}:</span>{" "}
                    {languages.length ? (
                      languages.map((t, i) => (
                        <span key={t.language}>
                          {i ? ", " : ""}
                          {LANGUAGE_LABEL[t.language] ?? t.language}{" "}
                          <span className={STATUS_LABEL[t.status].style}>{STATUS_LABEL[t.status].text.toLowerCase()}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-muted">not submitted yet</span>
                    )}
                  </p>
                ))}
                {state.rejected.map((t) => (
                  <p key={`${t.name}:${t.language}`} className="text-xs text-danger">
                    {TEMPLATE_LABEL[t.name]} ({LANGUAGE_LABEL[t.language] ?? t.language}) was rejected
                    {t.rejected_reason ? `: ${t.rejected_reason.replace(/_/g, " ").toLowerCase()}` : ""}.
                  </p>
                ))}
                {canManage ? <TemplateCheckButton businessId={businessId} /> : null}
              </div>
            ) : (
              <p className="text-xs text-muted">This starts by itself once your number is connected.</p>
            )}
          </Step>
        )}

        {/* The owner's text-only template sends no file. */}
        {ownTemplate && campaign?.header === "none" ? null : (
          <Step
            number={++step}
            done={state.openers > 0}
            title="Add the photos and brochures to send"
            description={
              ownTemplate
                ? "The one the caller asked for goes in your template's header, chosen by name."
                : "Your AI employee offers only what is here, and sends what the caller asked for by name."
            }
          >
            <Link href="/dashboard/integrations/whatsapp?tab=materials" className="text-sm font-semibold text-accent hover:underline">
              {setup.materials.length ? `Manage your ${setup.materials.length} file${setup.materials.length === 1 ? "" : "s"}` : "Add files"} →
            </Link>
          </Step>
        )}

        {managerUrl ? (
          <Step
            number={++step}
            done={null}
            title="Add a payment method in WhatsApp Manager"
            description={
              ownTemplate
                ? "Meta bills your business directly for each message your AI employee sends. Without a payment method Meta can stop your messages."
                : "Meta bills your business directly for the first message of each follow-up; the photos after it are free. Without a payment method Meta can stop your messages."
            }
          >
            <a href={managerUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-accent hover:underline">
              Open WhatsApp Manager →
            </a>
          </Step>
        ) : null}

        {viaAisensy ? (
          <Step
            number={++step}
            done={null}
            title="Keep credit in your AiSensy project"
            description="AiSensy bills your project for each message, and stops sending when its credit runs out. Customers' replies, and whether each message was delivered, show in AiSensy's inbox."
          >
            <a href="https://app.aisensy.com" target="_blank" rel="noreferrer" className="text-sm font-semibold text-accent hover:underline">
              Open AiSensy →
            </a>
          </Step>
        ) : null}

        {sender?.onboarding_type === "coexistence" ? (
          <Step number={++step} done={sender.history_sync_status === "done"} title="Your past chats">
            <p className="text-sm text-muted">
              {sender.history_sync_status ? HISTORY_LABEL[sender.history_sync_status] : "Not requested."}
              {sender.history_sync_status === "importing" && sender.history_sync_progress !== null
                ? ` (${sender.history_sync_progress}%)`
                : null}
              {sender.sync_error ? <span className="block text-xs text-danger">{sender.sync_error}</span> : null}
            </p>
          </Step>
        ) : null}

        <Step number={++step} done={state.enabled && state.ready} title="Follow-ups">
          <WhatsAppSettingsForm businessId={businessId} settings={settings} canManage={canManage} oneMessage={ownTemplate} />
        </Step>
      </ol>
    </div>
  );
}
