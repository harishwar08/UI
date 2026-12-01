/**
 * Whether an agent is ready to take calls, as a checklist on its Overview: published, not
 * paused, a number to call from, credit, new leads reaching it, and what it can do on a call. It
 * is built from the agent's page data, so the browser can show it without asking the server.
 */

import { rateLabel } from "@/lib/billing/plans";
import { formatPhone } from "@/lib/format";
import type { CallingNumber } from "@/lib/numbers/lines";
import { sanitizeAgentConfig, type AgentConfig } from "@/lib/studio/agent-config";
import { usableTransfers, type CompileIssue } from "@/lib/studio/compile";
import type { StudioAgentView } from "@/lib/studio/load";
import { maskedPhone, transferNumber } from "@/lib/studio/transfer-rules";
import { TELUGU_VOICES, voiceRatePaise } from "@/lib/studio/voices";

export type GoLiveItem = {
  key: "published" | "taking_calls" | "number" | "credit" | "leads" | "actions";
  label: string;
  // "todo" keeps the agent off calls; a "note" is worth knowing but doesn't.
  state: "done" | "todo" | "note";
  detail: string;
};

type ActionsInput = { draft: AgentConfig; verifiedNumbers: string[]; transfersLive: boolean };

/** Transfer warnings for a rule the compile leaves out as it's written, checked or not. */
export const DROPPED_TRANSFER = new Set(["transfer_when_missing", "transfer_number_missing", "transfer_number_invalid"]);

/** What the agent does on a call besides talk, in a few words: "Hangs up · transfers to 2 numbers". */
export function actionsSummary({ draft: unsaved, verifiedNumbers, transfersLive }: ActionsInput): string {
  // As the compiler reads it: an unsaved edit may hold an empty rule or a "when" of only spaces.
  const draft = sanitizeAgentConfig(unsaved);
  const { actions } = draft;
  if (!actions.enabled) return "Only talks: actions are off";
  const transfers = usableTransfers(draft, { verifiedNumbers, transfersLive }).length;
  const parts = [
    actions.endCall ? "Hangs up" : "Can't hang up",
    transfers ? `transfers to ${transfers} number${transfers === 1 ? "" : "s"}` : "",
    actions.voicemail.enabled ? (actions.voicemail.message ? "leaves a voicemail message" : "hangs up on voicemail") : "",
    actions.wait ? "waits when asked" : "",
    actions.keypad ? "presses menu keys" : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

/** What's worth knowing about the agent's actions before calls: never blocks going live. */
function actionsItem({ draft: unsaved, verifiedNumbers, transfersLive, liveFromBefore, numbersUnread }: ActionsInput & { liveFromBefore: boolean; numbersUnread: boolean }): GoLiveItem {
  const item = (state: GoLiveItem["state"], detail: string): GoLiveItem => ({ key: "actions", label: "Skills", state, detail });
  const draft = sanitizeAgentConfig(unsaved);
  const { actions } = draft;
  if (!actions.enabled) return item("note", "It only talks on calls: it can't hang up, transfer or wait for the caller.");
  if (actions.transfer.enabled && actions.transfer.rules.length) {
    if (!transfersLive) {
      return item(
        "note",
        liveFromBefore
          ? "This agent transfers calls today. Call transfer isn't on in the Studio yet, so going live stops those transfers until it is."
          : "Call transfer comes soon. Your transfer rules are kept until then."
      );
    }
    // The rules the compiler leaves out as written, from its own warnings, so this and the publish step agree.
    const warnings: CompileIssue[] = [];
    usableTransfers(draft, { verifiedNumbers, transfersLive }, warnings);
    const dropped = warnings.filter((w) => DROPPED_TRANSFER.has(w.code)).length;
    if (liveFromBefore && dropped) {
      return item("note", `Going live leaves out ${dropped === 1 ? "a transfer" : `${dropped} transfers`} that can't be used as written. Fix ${dropped === 1 ? "it" : "them"} under Skills first.`);
    }
    if (numbersUnread) return item("note", "Couldn't read your checked transfer numbers just now. Reload the page to see which transfers ring.");
    const verified = new Set(verifiedNumbers);
    const unchecked = [...new Set(actions.transfer.rules.map((r) => transferNumber(r.number)).filter((n): n is string => !!n && !verified.has(n)))];
    if (unchecked.length) return item("note", `Transfers to ${unchecked.map(maskedPhone).join(", ")} are off until you check ${unchecked.length === 1 ? "that number" : "those numbers"}.`);
  }
  return item("done", actionsSummary({ draft, verifiedNumbers, transfersLive }));
}

/** What calls cost in the draft's voice: "₹8 a minute in Divya's voice", or just the price for a voice we don't name. */
function callPrice(draft: AgentConfig): string {
  const { voiceId } = draft.voice;
  const name = TELUGU_VOICES.find((v) => v.id === voiceId)?.name;
  return `${rateLabel(voiceRatePaise(voiceId))} a minute${name ? ` in ${name}'s voice` : ""}`;
}

function creditDetail(credit: StudioAgentView["credit"], draft: AgentConfig | undefined): string {
  const price = draft ? callPrice(draft) : null;
  if (credit === "out") return `Out of call credit. Top up to call again.${price ? ` Calls cost ${price}.` : ""}`;
  if (credit === "unlimited") return `Calls use credits, ${price ? `${price}, ` : ""}but they don't stop when credits run low for now.`;
  return price ? `There's credit for calls, which cost ${price}.` : "There's credit for calls.";
}

/** Which number lead calls go out from, as the call path picks it (lines.ts). Test calls to your own phone aren't affected. */
function numberItem(number: CallingNumber): GoLiveItem {
  const item = (state: GoLiveItem["state"], detail: string): GoLiveItem => ({ key: "number", label: "Phone number", state, detail });
  if (number.kind === "platform") return item("done", "Calls to your leads go out from the platform's number.");
  if (number.kind === "none") return item("todo", "Calls to your leads need a number of your own. Buy or connect one under Phone numbers.");
  if (number.kind === "unread") return item("note", "Couldn't check your phone numbers just now. Reload the page to see which number calls go out from.");
  const shown = number.numbers.map(formatPhone).join(", ");
  if (number.paused) return item("todo", `${shown} ${number.numbers.length === 1 ? "is" : "are"} paused until you add credits. Calls wait until then.`);
  return item("done", `Calls to your leads go out from ${shown}.`);
}

export function goLiveChecklist(
  view: Pick<StudioAgentView, "status" | "publishedRevision" | "liveFromBefore" | "credit" | "newLeadsGoTo" | "callingNumber"> &
    Partial<Pick<StudioAgentView, "draft" | "verifiedNumbers" | "transfersLive" | "numbersUnread">>
): GoLiveItem[] {
  const published = view.publishedRevision > 0 || view.liveFromBefore;
  const paused = view.status === "paused";
  const actions = view.draft
    ? [
        actionsItem({
          draft: view.draft,
          verifiedNumbers: view.verifiedNumbers ?? [],
          transfersLive: view.transfersLive ?? false,
          liveFromBefore: view.liveFromBefore,
          numbersUnread: view.numbersUnread ?? false,
        }),
      ]
    : [];
  return [
    {
      key: "published",
      label: "Live",
      state: published ? "done" : "todo",
      detail: !published
        ? "Go live to put this agent on calls."
        : view.liveFromBefore
          ? "Calls use the script it had before the Studio until you go live."
          : "Calls use the live version.",
    },
    { key: "taking_calls", label: "Taking calls", state: paused ? "todo" : "done", detail: paused ? "Paused: it places no calls until you resume it." : "It isn't paused." },
    numberItem(view.callingNumber),
    {
      key: "credit",
      label: "Call credit",
      state: view.credit === "out" ? "todo" : "done",
      detail: creditDetail(view.credit, view.draft),
    },
    {
      key: "leads",
      label: "New leads",
      state: view.newLeadsGoTo ? "note" : "done",
      detail: view.newLeadsGoTo
        ? `New leads are called by ${view.newLeadsGoTo}, your first agent. Choosing which agent calls which leads comes soon.`
        : "New leads are called by this agent.",
    },
    ...actions,
  ];
}

export function readyForCalls(items: GoLiveItem[]): boolean {
  return items.every((item) => item.state !== "todo");
}
