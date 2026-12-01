import { LeadCallCard } from "@/components/owner/LeadCallCard";
import type { WhatsAppMessage } from "@/lib/database.types";
import { latestAttempt } from "@/lib/data/leads";
import type { Thread, ThreadMessage } from "@/lib/data/whatsapp";
import { formatPhone } from "@/lib/format";

const SOURCE_LABEL: Record<WhatsAppMessage["source"], string> = {
  agent: "AI agent",
  dashboard: "You (dashboard)",
  // From the WhatsApp Business app on the owner's phone, or AiSensy's inbox.
  business_app: "Your team",
  customer: "Customer",
  history: "Earlier chat",
};

const STATUS_LABEL: Partial<Record<WhatsAppMessage["status"], string>> = {
  waiting: "Waiting for the customer to reply",
  queued: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
};

export function whatsAppTime(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Media({ message }: { message: ThreadMessage }) {
  if (!message.mediaUrl) {
    return message.assetTitle ? <p className="text-xs text-muted">File: {message.assetTitle}</p> : null;
  }
  if (message.mediaKind === "image" || message.kind === "sticker") {
    return (
      <a href={message.mediaUrl} target="_blank" rel="noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link, not a static asset */}
        <img src={message.mediaUrl} alt={message.assetTitle ?? "Photo"} className="max-h-60 rounded-lg border border-border object-contain" />
      </a>
    );
  }
  return (
    <a href={message.mediaUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-accent hover:underline">
      Open {message.assetTitle ?? message.kind}
    </a>
  );
}

function Bubble({ message }: { message: ThreadMessage }) {
  const outgoing = message.direction === "out";
  const status =
    message.status === "failed"
      ? `Failed${message.error ? `: ${message.error}` : ""}`
      : outgoing
        ? STATUS_LABEL[message.status]
        : null;
  return (
    <li className={`flex ${outgoing ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] space-y-2 rounded-xl border px-3.5 py-2.5 ${
          outgoing ? "border-accent/30 bg-accent-soft" : "border-border bg-surface"
        }`}
      >
        <p className="text-xs font-semibold text-muted">
          {SOURCE_LABEL[message.source]} · {whatsAppTime(message.sent_at ?? message.created_at)}
        </p>
        <Media message={message} />
        {message.body ? <p className="whitespace-pre-wrap text-sm text-ink">{message.body}</p> : null}
        {status ? (
          <p className={`text-xs ${message.status === "failed" ? "text-danger" : "text-muted"}`}>{status}</p>
        ) : null}
      </div>
    </li>
  );
}

/** One customer's WhatsApp thread, read-only, with the call it came from beside it. */
export function WhatsAppThread({ thread }: { thread: Thread }) {
  const { conversation, messages, lead, windowOpen } = thread;
  const attempt = lead ? latestAttempt(lead) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            {conversation.customer_name || lead?.name || formatPhone(conversation.customer_phone)}
          </h2>
          <p className="text-sm text-muted">{formatPhone(conversation.customer_phone)}</p>
        </div>
        <p className="text-xs text-muted">
          {conversation.opted_out_at
            ? `Replied STOP on ${whatsAppTime(conversation.opted_out_at)}: nothing more is sent`
            : windowOpen
              ? `Chat open until ${whatsAppTime(conversation.window_expires_at)}`
              : "Chat closed: only an approved template can start it again"}
        </p>
      </div>

      {lead ? <LeadCallCard lead={lead} attempt={attempt} /> : null}

      {messages.length ? (
        <ol className="space-y-3">
          {messages.map((message) => (
            <Bubble key={message.id} message={message} />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">No messages in this conversation yet.</p>
      )}
    </div>
  );
}
