"use client";

import { Check, Server, Sparkles, Type } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Button, buttonClass } from "../../../ui/Button";
import { useToast } from "../../../ui/Toast";
import { TOOL_KINDS, type CustomTool, type ToolKind } from "../../fixtures";
import { FieldLabel, TextArea, TextInput } from "../../ui/controls";
import { Select } from "../../ui/Select";
import { Sheet } from "../../ui/Sheet";

const SNAKE = /^[a-z][a-z0-9_]*$/;

function Step({ n, title, children, note }: { n: number; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="flex items-center gap-2.5 text-[0.9063rem] font-medium">
        <span className="flex size-[1.375rem] items-center justify-center rounded-full bg-rf-ink text-[0.7188rem] text-white">{n}</span>
        {title}
      </h3>
      {note && <p className="ml-8 mt-2 text-[0.8125rem] text-rf-ink-2">{note}</p>}
      <div className="ml-[0.6875rem] mt-3 space-y-4 border-l border-rf-line pl-5">{children}</div>
    </section>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 text-[0.7813rem] text-rf-subtle">{children}</p>;
}

const SOURCES = [
  { value: "fixed", label: "Fixed value", icon: <Type /> },
  { value: "variable", label: "From a variable", icon: <Sparkles /> },
];
const NORMALIZE = [
  { value: "none", label: "None", icon: <Type /> },
  { value: "digits", label: "Digits only" },
  { value: "lower", label: "Lowercase" },
];
const MATCH = [
  { value: "exact", label: "Exact match", icon: <Check /> },
  { value: "last4", label: "Last 4 characters" },
  { value: "fuzzy", label: "Close match" },
];

function VerifierFields() {
  const [source, setSource] = useState("fixed");
  const [normalize, setNormalize] = useState("none");
  const [match, setMatch] = useState("exact");
  const [refSource, setRefSource] = useState("fixed");
  return (
    <>
      <Step n={2} title="How to verify">
        <div>
          <FieldLabel>Input source</FieldLabel>
          <Select label="Input source" value={source} options={SOURCES} onChange={setSource} />
          <Hint>Where the tool&apos;s single subject value comes from.</Hint>
        </div>
        <div>
          <FieldLabel required>Fixed value</FieldLabel>
          <TextInput placeholder="e.g. 560001" />
        </div>
        <div>
          <FieldLabel>Normalize as</FieldLabel>
          <Select label="Normalize as" value={normalize} options={NORMALIZE} onChange={setNormalize} />
          <Hint>Normalize both sides before comparing (e.g. strip phone formatting).</Hint>
        </div>
        <div>
          <FieldLabel>Match mode</FieldLabel>
          <Select label="Match mode" value={match} options={MATCH} onChange={setMatch} />
        </div>
        <div>
          <FieldLabel>Reference source</FieldLabel>
          <Select label="Reference source" value={refSource} options={SOURCES} onChange={setRefSource} />
          <Hint>The stored value to check against.</Hint>
        </div>
        <div>
          <FieldLabel required>Reference value</FieldLabel>
          <TextInput placeholder="e.g. the last 4 digits on file" />
        </div>
      </Step>
      <Step n={3} title="What the agent says" note="Optional lines the agent can speak after the check. Leave blank to let the prompt decide.">
        <div>
          <FieldLabel>On match</FieldLabel>
          <TextArea rows={2} placeholder="Thanks — that matches what we have." />
        </div>
        <div>
          <FieldLabel>On mismatch</FieldLabel>
          <TextArea rows={2} placeholder="That doesn't match our records. Could you check once more?" />
        </div>
      </Step>
    </>
  );
}

function RequestFields({ kind }: { kind: ToolKind }) {
  const [method, setMethod] = useState("GET");
  if (kind === "validator") {
    return (
      <Step n={2} title="What to check">
        <div>
          <FieldLabel>Format</FieldLabel>
          <Select label="Format" value={method} options={["Phone number", "Email", "PIN code", "PAN"].map((v) => ({ value: v, label: v }))} onChange={setMethod} placeholder="Pick a format" />
        </div>
      </Step>
    );
  }
  return (
    <Step n={2} title={kind === "mock" ? "Mock response" : "Request"}>
      {kind === "api" && (
        <div className="flex gap-2">
          <Select label="Method" className="w-[6.875rem]" value={method} options={["GET", "POST", "PUT", "PATCH"].map((v) => ({ value: v, label: v }))} onChange={setMethod} />
          <TextInput placeholder="https://api.example.com/bookings" className="flex-1" />
        </div>
      )}
      <div>
        <FieldLabel>{kind === "mock" ? "Response body" : "Body"}</FieldLabel>
        <TextArea rows={5} className="font-mono text-[0.7813rem]" placeholder={'{\n  "status": "confirmed"\n}'} />
      </div>
    </Step>
  );
}

/** "Configure tool": name and describe it, then what it does, by its kind. */
export function ToolSheet({ kind, open, onClose, onAdd }: { kind: ToolKind; open: boolean; onClose: () => void; onAdd: (tool: Omit<CustomTool, "id">) => void }) {
  const meta = TOOL_KINDS.find((t) => t.kind === kind);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tried, setTried] = useState(false);
  const toast = useToast();
  const nameBad = tried && !SNAKE.test(name);
  const descBad = tried && !description.trim();

  if (kind === "mcp") {
    return (
      <Sheet open={open} onClose={onClose} title="Add MCP tools" width="w-[26.25rem]">
        <div className="flex h-full flex-col items-center justify-center pb-16 text-center">
          <span className="flex size-[4.5rem] items-center justify-center rounded-2xl bg-rf-brand-soft">
            <Server className="size-8 text-rf-brand" />
          </span>
          <p className="mt-5 text-[1rem] font-medium">No integrations connected</p>
          <p className="mt-1 text-[0.8125rem] text-rf-ink-2">Connect a server, then pick its tools.</p>
          <div className="mt-5 flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Link href="/dashboard/integrations" className={buttonClass("primary", "md")}>
              Add integration
            </Link>
          </div>
        </div>
      </Sheet>
    );
  }

  const add = () => {
    setTried(true);
    if (!SNAKE.test(name) || !description.trim()) return;
    onAdd({ kind, name, description: description.trim() });
    toast("Tool added");
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={meta?.name ?? "Configure tool"}
      description={meta?.detail}
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" onClick={add}>
            Add tool
          </Button>
        </>
      }
    >
      <Step n={1} title="Name & describe the tool">
        <div>
          <FieldLabel required htmlFor="tool-name">
            Tool name
          </FieldLabel>
          <TextInput id="tool-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "verifier" ? "e.g. verify_last4" : "e.g. fetch_booking"} invalid={nameBad} />
          <Hint>Use snake_case — e.g. verify_last4, check_account_pin. No spaces.</Hint>
        </div>
        <div>
          <FieldLabel
            required
            htmlFor="tool-desc"
            aside={
              <Button variant="secondary" size="sm" icon={<Sparkles className="size-3.5" />} onClick={() => toast("Write a line first, then Improve rewrites it", "info")}>
                Improve
              </Button>
            }
          >
            What does this tool do?
          </FieldLabel>
          <TextArea id="tool-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Creates a support ticket from a problem the caller reports." className={descBad ? "border-rf-bad" : ""} />
          <Hint>The agent uses the name and description of the tool to decide when to call it.</Hint>
        </div>
      </Step>
      {kind === "verifier" ? <VerifierFields /> : <RequestFields kind={kind} />}
    </Sheet>
  );
}
