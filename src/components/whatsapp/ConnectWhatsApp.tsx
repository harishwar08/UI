"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import { CampaignSetup, type CampaignSetupData } from "@/components/whatsapp/CampaignSetup";
import { PROVIDER_NAME, PROVIDERS, ProviderTile } from "@/components/whatsapp/ProviderTile";
import type { WhatsAppProviderId } from "@/lib/database.types";

type FacebookSdk = {
  init(options: Record<string, unknown>): void;
  login(callback: (response: { authResponse?: { code?: string } | null }) => void, options: Record<string, unknown>): void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

let sdk: Promise<FacebookSdk> | null = null;

/** Facebook's SDK, loaded once per page. */
function loadSdk(appId: string, version: string): Promise<FacebookSdk> {
  sdk ??= new Promise<FacebookSdk>((resolve, reject) => {
    const ready = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: true, version });
      resolve(window.FB!);
    };
    if (window.FB) return ready();
    window.fbAsyncInit = ready;
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      sdk = null;
      reject(new Error("Facebook's sign-in didn't load. Check your connection, or turn off an ad blocker for this page."));
    };
    document.body.appendChild(script);
  });
  return sdk;
}

/** What Meta's popup reports about the account and number the business chose. */
type SignupSession = {
  event: string;
  wabaId: string | null;
  phoneNumberId: string | null;
  metaBusinessId: string | null;
  error: string | null;
};

export type ConnectedNumber = {
  displayPhone: string | null;
  verifiedName: string | null;
  onboardingType: "manual" | "new" | "coexistence";
  provider: WhatsAppProviderId;
  /** It sends the owner's own template: AiSensy, or Meta on the owner's token. */
  ownTemplate: boolean;
  problem: string | null;
};

type MetaSignupConfig = { appId: string; configId: string; graphVersion: string };

type Props = {
  businessId: string;
  canManage: boolean;
  connected: ConnectedNumber | null;
  /** Null when the platform hasn't set up Meta's Embedded Signup yet. */
  signup: MetaSignupConfig | null;
  campaignSetup: CampaignSetupData;
  /** The way to send already picked, e.g. from its card on the Integrations page. */
  initialProvider: WhatsAppProviderId | null;
};

const MODE_LABEL: Record<ConnectedNumber["onboardingType"], string> = {
  coexistence: "Also on your WhatsApp Business app",
  new: "Your own WhatsApp number",
  manual: "Connected by the platform team",
};

type Message = { tone: "good" | "bad"; text: string } | null;

const primary = "rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50";
const secondary =
  "rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:border-accent disabled:opacity-50";

/**
 * Connect WhatsApp, one of two ways: through AiSensy, with the business's AiSensy API key and the
 * campaign it sends, or through Meta's Cloud API directly, with the owner's own Meta app's Phone
 * number ID, token and template (or Meta's signup popup, once the platform has it).
 */
export function ConnectWhatsApp({ businessId, canManage, connected, signup, campaignSetup, initialProvider }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [choice, setChoice] = useState<WhatsAppProviderId | null>(initialProvider);
  // A number that sends its owner's template has its setup edited in place, opened straight away
  // when the template isn't set up yet.
  const [editing, setEditing] = useState(!campaignSetup.campaign);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function disconnect() {
    const confirmed = await confirm({
      title: "Disconnect your WhatsApp number?",
      message:
        "Callers who ask for details on WhatsApp won't be sent anything, and new messages won't show here. Your messages so far stay. You can connect again any time.",
      confirmLabel: "Disconnect",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    const res = await fetch("/api/integrations/whatsapp/connect", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId }),
    });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError("Could not disconnect the number.");
  }

  if (connected) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink">
              {connected.displayPhone ?? "Your number"}
              {connected.verifiedName ? <span className="font-normal text-muted"> · {connected.verifiedName}</span> : null}
            </p>
            <p className="text-xs text-muted">
              {connected.provider === "aisensy"
                ? `Through ${PROVIDER_NAME.aisensy}`
                : connected.ownTemplate
                  ? "Through your own Meta app"
                  : MODE_LABEL[connected.onboardingType]}
              {connected.problem ? <span className="font-semibold text-danger"> · {connected.problem}</span> : null}
            </p>
          </div>
          {canManage ? (
            <span className="flex flex-wrap gap-2">
              {connected.ownTemplate && !editing ? (
                <button type="button" onClick={() => setEditing(true)} className={secondary}>
                  Edit {PROVIDER_NAME[connected.provider]} setup
                </button>
              ) : null}
              <button type="button" onClick={disconnect} disabled={busy} className={secondary}>
                Disconnect
              </button>
            </span>
          ) : null}
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {canManage && connected.ownTemplate && editing ? (
          <CampaignSetup
            provider={connected.provider}
            businessId={businessId}
            data={campaignSetup}
            onCancel={campaignSetup.campaign ? () => setEditing(false) : undefined}
            onSaved={() => {
              setEditing(false);
              router.refresh();
            }}
          />
        ) : null}
      </div>
    );
  }

  if (!canManage) return <p className="text-sm text-muted">Only the business owner can connect a WhatsApp number.</p>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="How to send">
        {PROVIDERS.map((provider) => (
          <ProviderTile
            key={provider}
            provider={provider}
            status="not set up"
            selected={choice === provider}
            onSelect={() => setChoice(provider)}
          />
        ))}
      </div>
      {choice ? (
        <CampaignSetup key={choice} provider={choice} businessId={businessId} data={campaignSetup} onSaved={() => router.refresh()} />
      ) : null}
      {choice === "meta" && signup ? (
        <details className="rounded-2xl border border-border bg-background px-5 py-4">
          <summary className="cursor-pointer text-sm font-semibold text-ink">No Meta app of your own? Connect with Facebook sign-in instead</summary>
          <div className="mt-4">
            <MetaSignup businessId={businessId} signup={signup} />
          </div>
        </details>
      ) : null}
      {!choice ? (
        <p className="text-xs text-muted">
          Pick {PROVIDER_NAME.aisensy} if your number is on AiSensy (you only need its API key), or {PROVIDER_NAME.meta} if it is
          in your own Meta app (you need its Phone number ID and a permanent token).
        </p>
      ) : null}
    </div>
  );
}

/**
 * Meta's signup popup, where the owner signs in to Facebook and picks their WhatsApp number.
 * Either the number they already use on the WhatsApp Business app (it keeps working on their
 * phone) or a number not on WhatsApp yet.
 */
function MetaSignup({ businessId, signup }: { businessId: string; signup: MetaSignupConfig }) {
  const router = useRouter();
  const session = useRef<SignupSession | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    // Loaded before any click, so the popup opens straight from the click and isn't blocked.
    loadSdk(signup.appId, signup.graphVersion)
      .then(() => setReady(true))
      .catch((err: Error) => setMessage({ tone: "bad", text: err.message }));

    function onMessage(event: MessageEvent) {
      if (!event.origin.endsWith("facebook.com")) return;
      let data: { type?: string; event?: string; data?: Record<string, unknown> } | null = null;
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      const text = (key: string) => (typeof data.data?.[key] === "string" && data.data[key] ? String(data.data[key]) : null);
      session.current = {
        event: String(data.event ?? ""),
        wabaId: text("waba_id"),
        phoneNumberId: text("phone_number_id"),
        metaBusinessId: text("business_id"),
        error: text("error_message"),
      };
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [signup]);

  async function finish(code: string) {
    // The popup's report usually arrives just before the code; give it a moment if not.
    for (let i = 0; i < 30 && !session.current?.wabaId; i++) await new Promise((r) => setTimeout(r, 100));
    const info = session.current;
    if (!info?.wabaId) {
      setMessage({ tone: "bad", text: info?.error ?? "Meta didn't say which WhatsApp account you chose. Please try again." });
      return;
    }
    const res = await fetch("/api/integrations/whatsapp/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessId,
        code,
        wabaId: info.wabaId,
        phoneNumberId: info.phoneNumberId,
        metaBusinessId: info.metaBusinessId,
        mode: info.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" ? "coexistence" : "new",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ tone: "bad", text: data.error ?? "Could not connect the number." });
      return;
    }
    setMessage({
      tone: "good",
      text: `Connected ${data.displayPhone}. Your message templates are going to Meta for review, which usually takes a few minutes.`,
    });
    router.refresh();
  }

  function launch(existingApp: boolean) {
    if (!window.FB) return;
    setBusy(true);
    setMessage(null);
    session.current = null;
    // Called straight from the click: browsers block popups opened later.
    window.FB.login(
      (response) => {
        const code = response.authResponse?.code;
        if (!code) {
          setBusy(false);
          if (session.current?.error) setMessage({ tone: "bad", text: session.current.error });
          return;
        }
        finish(code)
          .catch(() => setMessage({ tone: "bad", text: "Could not connect the number. Please try again." }))
          .finally(() => setBusy(false));
      },
      {
        config_id: signup.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: existingApp ? { setup: {}, featureType: "whatsapp_business_app_onboarding" } : { setup: {} },
      }
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => launch(true)} disabled={!ready || busy} className={primary}>
          {busy ? "Connecting…" : "Connect the number on my WhatsApp Business app"}
        </button>
        <button type="button" onClick={() => launch(false)} disabled={!ready || busy} className={secondary}>
          Use a new number
        </button>
      </div>
      <p className="text-xs text-muted">
        A Facebook window opens: sign in, choose your business and number, and confirm. With the WhatsApp Business app you
        keep chatting on your phone as before, and you can bring in your past chats. A new number must not be on WhatsApp
        yet; Meta texts or calls it with a code.
      </p>
      {message ? <p className={`text-sm ${message.tone === "good" ? "text-accent" : "text-danger"}`}>{message.text}</p> : null}
    </div>
  );
}
