type Query = Record<string, string | string[] | undefined>;
export type Notice = { tone: "good" | "bad"; text: string } | null;

const read = (query: Query, key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);

/** Turns the Facebook connect redirect's query into a message for the owner. */
export function metaNotice(query: Query): Notice {
  switch (read(query, "meta")) {
    case "connected": {
      const count = Number(read(query, "pages") ?? 0);
      const skipped = read(query, "skipped");
      return {
        tone: count ? "good" : "bad",
        text:
          `${count ? `Connected ${count} Page${count === 1 ? "" : "s"}. New lead ad submissions will now be called automatically.` : "No Pages were connected."}` +
          (skipped ? ` Skipped (already linked to another business): ${skipped}.` : ""),
      };
    }
    case "cancelled":
      return { tone: "bad", text: "Facebook connection was cancelled." };
    case "no_pages":
      return { tone: "bad", text: "No Pages were shared. Connect again and tick the Page your ads run from." };
    case "not_owner":
      return { tone: "bad", text: "Only the business owner can connect a Facebook Page." };
    case "not_configured":
      return { tone: "bad", text: "Connecting Facebook isn't switched on for this platform yet." };
    case "error":
      return { tone: "bad", text: `Could not connect Facebook: ${read(query, "reason") ?? "unknown error"}` };
    default:
      return null;
  }
}

/** Turns the Google connect redirect's query into a message for the owner. */
export function googleNotice(query: Query): Notice {
  switch (read(query, "google")) {
    case "connected":
      return { tone: "good", text: "Google Calendar connected. Visits booked on calls from now on are added to it." };
    case "cancelled":
      return { tone: "bad", text: "Google Calendar connection was cancelled." };
    case "not_owner":
      return { tone: "bad", text: "Only the business owner can connect Google Calendar." };
    case "not_configured":
      return { tone: "bad", text: "Connecting Google Calendar isn't switched on for this platform yet." };
    case "error":
      return { tone: "bad", text: `Could not connect Google Calendar: ${read(query, "reason") ?? "unknown error"}` };
    default:
      return null;
  }
}
