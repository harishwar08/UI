import { StatusPill } from "../deploy/kit/Table";

type Status = "draft" | "running" | "paused" | "completed";

const LOOK = {
  draft: { tone: "muted", label: "Draft" },
  running: { tone: "good", label: "Running" },
  paused: { tone: "warn", label: "Paused" },
  completed: { tone: "brand", label: "Completed" },
} as const;

export function CampaignStatus({ status }: { status: Status }) {
  const look = LOOK[status];
  return (
    <span>
      <StatusPill tone={look.tone} pulse={status === "running"}>
        {look.label}
      </StatusPill>
    </span>
  );
}
