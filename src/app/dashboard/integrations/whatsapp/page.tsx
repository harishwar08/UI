import Link from "next/link";

import { whatsAppTime, WhatsAppThread } from "@/components/owner/WhatsAppThread";
import { AppSectionPage } from "@/components/shell/AppSectionPage";
import { EmptyState } from "@/components/ui/EmptyState";
import { MaterialsLibrary } from "@/components/whatsapp/MaterialsLibrary";
import { PROVIDERS } from "@/components/whatsapp/ProviderTile";
import { SetupPanel } from "@/components/whatsapp/SetupPanel";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import {
  campaignSetupData,
  getWhatsAppOverview,
  getWhatsAppSetup,
  getWhatsAppThread,
  type ConversationItem,
  type Thread,
} from "@/lib/data/whatsapp";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { formatPhone } from "@/lib/format";
import { graphVersion } from "@/lib/meta/graph";
import { ownerPages } from "@/lib/pages";
import { createAdminClient } from "@/lib/supabase/admin";
import { setupState } from "@/lib/whatsapp/setup-state";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TABS = ["conversations", "materials", "setup"] as const;
type Tab = (typeof TABS)[number];

/** Meta's Embedded Signup, once the platform's Meta app has a configuration for it. */
function signupConfig() {
  const appId = process.env.META_APP_ID?.trim();
  const configId = process.env.WHATSAPP_ES_CONFIG_ID?.trim();
  return appId && configId ? { appId, configId, graphVersion: graphVersion() } : null;
}

function Conversations({ conversations, thread }: { conversations: ConversationItem[]; thread: Thread | null }) {
  if (!conversations.length) {
    return (
      <EmptyState
        title="No WhatsApp messages yet"
        description="When a caller asks for details on WhatsApp, what your AI employee sends them and their replies appear here."
      />
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <nav aria-label="Conversations" className={thread ? "hidden lg:block" : undefined}>
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {conversations.map((c) => {
            const active = c.id === thread?.conversation.id;
            return (
              <li key={c.id}>
                <Link
                  href={`/dashboard/integrations/whatsapp?c=${c.id}`}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={`block px-4 py-3 transition hover:bg-accent-soft ${active ? "bg-accent-soft" : ""}`}
                >
                  <p className="truncate text-sm font-semibold text-ink">{c.customer_name || c.leadName || formatPhone(c.customer_phone)}</p>
                  <p className="flex justify-between gap-2 text-xs text-muted">
                    <span className="truncate">{formatPhone(c.customer_phone)}</span>
                    <span className="shrink-0">{whatsAppTime(c.last_message_at)}</span>
                  </p>
                  {c.opted_out_at ? <p className="text-xs font-semibold text-danger">Replied STOP</p> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <section aria-label="Conversation">
        {thread ? (
          <>
            <Link href="/dashboard/integrations/whatsapp" scroll={false} className="mb-4 inline-block text-sm font-semibold text-accent hover:underline lg:hidden">
              All conversations
            </Link>
            <WhatsAppThread thread={thread} />
          </>
        ) : (
          <p className="hidden rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted lg:block">
            Pick a conversation to read it.
          </p>
        )}
      </section>
    </div>
  );
}

export default async function WhatsAppPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const selectedId = typeof query.c === "string" ? query.c : null;

  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const overview = business ? await getWhatsAppOverview(business.id) : null;

  if (!business || !overview?.ready) {
    return (
      <AppSectionPage meta={ownerPages.whatsapp} showEmpty={false}>
        <div className="mt-6">
          <EmptyState title="WhatsApp isn't switched on yet" description="The platform team is setting it up." />
        </div>
      </AppSectionPage>
    );
  }

  const admin = createAdminClient();
  const [setup, canManage, thread] = await Promise.all([
    getWhatsAppSetup(business.id, workspace.aiEmployees),
    admin ? canManageBusiness(admin, session, business.id) : Promise.resolve(false),
    selectedId ? getWhatsAppThread(business.id, selectedId) : Promise.resolve(null),
  ]);
  const state = setupState(setup.sender, setup.templates, setup.materials, setup.settings.enabled, setup.settings.campaign);

  const asked = TABS.find((t) => t === query.tab);
  const tab: Tab = asked ?? (thread || state.ready || overview.conversations.length ? "conversations" : "setup");
  const tabs: { id: Tab; label: string; note?: string }[] = [
    { id: "conversations", label: "Conversations", note: overview.conversations.length ? String(overview.conversations.length) : undefined },
    { id: "materials", label: "Photos & brochures", note: setup.materials.length ? String(setup.materials.length) : undefined },
    { id: "setup", label: "Setup", note: state.ready ? undefined : "to do" },
  ];

  return (
    <AppSectionPage meta={ownerPages.whatsapp} showEmpty={false}>
      <nav aria-label="WhatsApp sections" className="mt-2 mb-6 flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = t.id === tab;
          return (
            <Link
              key={t.id}
              href={`/dashboard/integrations/whatsapp?tab=${t.id}`}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                active ? "border-ink bg-ink text-surface" : "border-border bg-surface text-foreground hover:border-accent"
              }`}
            >
              {t.label}
              {t.note ? (
                <span className={`text-xs ${active ? "text-surface/70" : t.note === "to do" ? "text-danger" : "text-muted"}`}>{t.note}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {tab === "conversations" ? <Conversations conversations={overview.conversations} thread={thread} /> : null}
      {tab === "materials" ? <MaterialsLibrary businessId={business.id} materials={setup.materials} canManage={canManage} /> : null}
      {tab === "setup" ? (
        <SetupPanel
          businessId={business.id}
          canManage={canManage}
          setup={setup}
          state={state}
          signup={signupConfig()}
          campaignSetup={campaignSetupData(setup.sender, setup.settings, setup.materials, {
            businessName: business.name ?? "",
            agentName: workspace.aiEmployees[0]?.name ?? "",
          })}
          initialProvider={PROVIDERS.find((p) => p === query.provider) ?? null}
        />
      ) : null}
    </AppSectionPage>
  );
}
