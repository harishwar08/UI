"use client";

import { useId, useState, useRef } from "react";

import type { AgentKnowledgeStatus } from "@/lib/cartesia/agent-knowledge";
import type { KnowledgeDocument } from "@/lib/database.types";
import { KNOWLEDGE_CHAR_LIMIT, type KnowledgeUsage } from "@/lib/voice/knowledge-bundle";

import { KnowledgeDocumentView, type DocumentMemory } from "./KnowledgeDocumentView";
import { KnowledgeMeter } from "./KnowledgeMeter";

interface DocumentUploaderProps {
  aiEmployeeId: string;
  employeeName: string;
  onUploadSuccess: () => void;
  onProceedToCall?: () => void;
  documents?: KnowledgeDocument[];
  // Not shown any more: owners see documents, not chunks.
  totalChunks?: number;
  onDeleteDocument?: (docId: string) => void;
  // The documents are still being fetched, so an empty list doesn't yet mean there are none.
  loading?: boolean;
}

// Beside each document's name: how much of it is in the agent's memory.
const MEMORY_CHIP: Record<DocumentMemory["sent"], { text: string; className: string }> = {
  all: { text: "In memory", className: "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300" },
  part: { text: "Partly in memory", className: "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300" },
  none: { text: "Not in memory", className: "border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" },
};

// "18 Oct", with the year only when it isn't this year's.
function uploadedOn(iso: string) {
  const date = new Date(iso);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) });
}

// What the helpers below read of a stored document. (`Pick` below is a file the owner chose, so
// TypeScript's own Pick<> isn't usable in this file.)
type DocumentFacts = {
  source_type: KnowledgeDocument["source_type"];
  file_type: string;
  metadata: KnowledgeDocument["metadata"];
};

// A text field of a document's metadata, or "" when it is missing or not text.
function metadataText(doc: { metadata: DocumentFacts["metadata"] }, key: string): string {
  const value = doc.metadata?.[key];
  return typeof value === "string" ? value : "";
}

// What kind of document it is, in words an owner knows, not a file type like "text/markdown".
function documentKind(doc: DocumentFacts) {
  const type = doc.file_type ?? "";
  const file = metadataText(doc, "original_filename");
  if (doc.source_type === "voice_transcript" || type === "audio/transcript") return "Voice recording";
  if (doc.source_type === "direct_note") return "Note";
  if (type === "text/script") return "Call script";
  if (type.includes("pdf") || /\.pdf$/i.test(file)) return "PDF";
  if (type.includes("markdown") || /\.md$/i.test(file)) return "Markdown file";
  if (type.includes("csv") || /\.csv$/i.test(file)) return "CSV file";
  if (type.includes("json") || /\.json$/i.test(file)) return "JSON file";
  return "Text file";
}

const number = (n: number) => n.toLocaleString("en-IN");

// Text files the browser can measure before upload, the way the server reads them. PDFs are measured only after.
const TEXT_FILE = /\.(txt|md|csv|json)$/i;

// The server refuses larger files too (upload-document/route.ts).
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const TOO_LARGE = "Larger than 10 MB. Split it, or upload the parts that matter.";

// '"A"', '"A" and "B"', '"A", "B" and "C"'.
function listOf(names: string[], last = "and") {
  const quoted = names.map((name) => `"${name}"`);
  if (quoted.length < 2) return quoted[0] ?? "";
  return `${quoted.slice(0, -1).join(", ")} ${last} ${quoted[quoted.length - 1]}`;
}

// What a knowledge base over the limit loses, e.g. 'The agent will not get the end of "X" or any of "Y".'
// With the lookup tool nothing is lost: the agent looks those parts up during the call instead.
function whatIsCut(usage: KnowledgeUsage) {
  const part = usage.items.filter((item) => item.sent === "part").map((item) => item.name);
  const none = usage.items.filter((item) => item.sent === "none").map((item) => item.name);
  const lost = [part.length ? `the end of ${listOf(part)}` : "", none.length ? `${usage.lookup ? "all" : "any"} of ${listOf(none, usage.lookup ? "and" : "or")}` : ""].filter(Boolean);
  if (!lost.length) return "";
  return usage.lookup
    ? `The agent looks up ${lost.join(" and ")} during the call, which takes a moment longer than what it has to hand.`
    : `The agent will not get ${lost.join(" or ")}.`;
}

// Splitting is no way round the limit, which is on the total: it only lets the owner choose what is cut.
function fitAdvice(limit: number) {
  return `To make it fit, remove or shorten a document, or split a big file into smaller ones so you can delete the parts that matter least. Splitting on its own gives no extra room: the ${number(limit)} characters are for all documents together.`;
}

// A file chosen for upload. Each one becomes its own document.
type Pick = {
  key: number;
  file: File;
  title: string;
  // Characters of text, read in the browser; null until read, and for PDFs, which only the server can read.
  chars: number | null;
  state: "ready" | "uploading" | "done" | "failed";
  error?: string;
};

type Status = { text: string; isError: boolean; uploaded?: string[]; failed?: string[] };

export function DocumentUploader({
  aiEmployeeId,
  employeeName,
  onUploadSuccess,
  onProceedToCall,
  documents = [],
  onDeleteDocument,
  loading = false,
}: DocumentUploaderProps) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const nextPickKey = useRef(0);
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  // What the agent carries, as the knowledge meter last read it (GET only).
  const [agentStatus, setAgentStatus] = useState<AgentKnowledgeStatus | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [statusMessage, setStatusMessage] = useState<Status | null>(null);
  // Undefined until someone opens or closes a document: until then the first one shows open,
  // so the knowledge base opens straight onto what the agent knows.
  const [chosenDocId, setExpandedDocId] = useState<string | null | undefined>(undefined);
  const expandedDocId = chosenDocId === undefined ? (documents[0]?.id ?? null) : chosenDocId;
  // Whether the open document shows its dashboard in edit mode.
  const [openEditing, setOpenEditing] = useState(false);
  // The plain-text editor, the fallback reached from the dashboard editor.
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftText, setDraftText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  // With documents stored, the dropzone stays folded away until the owner asks to add another.
  const [uploadOpen, setUploadOpen] = useState(false);
  const uploadPanelId = useId();

  const fileInputRef = useRef<HTMLInputElement>(null);

  function startEditing(doc: { id: string; name: string; raw_text: string }) {
    setEditingDocId(doc.id);
    setExpandedDocId(null);
    setDraftName(doc.name);
    setDraftText(doc.raw_text);
    setEditError("");
  }

  // The server re-chunks changed text, so the next call already uses the edit.
  async function saveEdit() {
    if (!editingDocId) return;
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await fetch("/api/rag/documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingDocId, name: draftName, text: draftText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save the change.");
      setEditingDocId(null);
      setStatusMessage({ text: `✓ Saved "${data.document?.name ?? draftName}". Calls use the new version from now on.`, isError: false });
      onUploadSuccess();
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  }

  function updatePick(key: number, change: Partial<Pick>) {
    setPicks((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p)));
  }

  function addFiles(list: FileList) {
    const added: Pick[] = Array.from(list)
      .filter((f) => !picks.some((p) => p.file.name === f.name && p.file.size === f.size && p.file.lastModified === f.lastModified))
      .map((f) => ({
        key: nextPickKey.current++,
        file: f,
        title: f.name.replace(/\.[^/.]+$/, ""),
        chars: null,
        ...(f.size > MAX_UPLOAD_BYTES ? { state: "failed" as const, error: TOO_LARGE } : { state: "ready" as const }),
      }));
    if (!added.length) return;
    setPicks((all) => [...all, ...added]);
    setStatusMessage(null);
    // Measured as the server will store them, so the limit can be checked before anything is uploaded.
    for (const pick of added) {
      if (!TEXT_FILE.test(pick.file.name)) continue;
      pick.file.text().then(
        (text) => updatePick(pick.key, { chars: text.replace(/\r\n/g, "\n").trim().length }),
        () => {}
      );
    }
  }

  // Back to the empty box. Clearing the input lets the same files be picked again.
  function clearSelection() {
    setPicks([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // One file after another, each its own document; a failure on one doesn't stop the rest.
  async function handleUpload() {
    const queue = picks.filter((p) => p.state !== "done" && p.file.size <= MAX_UPLOAD_BYTES);
    if (!queue.length) {
      setStatusMessage({ text: "Please select a file to upload", isError: true });
      return;
    }

    setIsUploading(true);
    setStatusMessage(null);
    const uploaded: string[] = [];
    const failed: string[] = [];

    for (const [index, pick] of queue.entries()) {
      setProgress({ at: index + 1, of: queue.length });
      updatePick(pick.key, { state: "uploading", error: undefined });
      const formData = new FormData();
      formData.append("file", pick.file);
      formData.append("aiEmployeeId", aiEmployeeId);
      if (pick.title.trim()) formData.append("title", pick.title.trim());
      try {
        const res = await fetch("/api/rag/upload-document", { method: "POST", body: formData });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to upload and index document");
        updatePick(pick.key, { state: "done" });
        uploaded.push(data.name);
      } catch (err) {
        updatePick(pick.key, { state: "failed", error: (err as Error).message || "Failed to upload document" });
        failed.push(pick.title.trim() || pick.file.name);
      }
    }

    setIsUploading(false);
    setProgress(null);
    if (uploaded.length) onUploadSuccess();
    const them = uploaded.length === 1 ? "it" : "them";
    if (!failed.length) {
      setStatusMessage({ text: `✓ Uploaded ${listOf(uploaded)}. Calls use ${them} from now on.`, isError: false, uploaded });
      clearSelection();
      setUploadOpen(false);
      return;
    }
    // The failed files stay, with their reasons, to fix or remove and try again.
    setPicks((all) => all.filter((p) => p.state !== "done"));
    setUploadOpen(true);
    setStatusMessage({
      text: `${uploaded.length ? `Uploaded ${listOf(uploaded)}. ` : ""}${listOf(failed)} failed: see why below, then try again or remove ${failed.length === 1 ? "it" : "them"}.`,
      isError: true,
      uploaded,
      failed,
    });
  }

  const hasDocuments = documents.length > 0;
  const newest = hasDocuments
    ? documents.reduce((a, b) => (new Date(b.created_at).getTime() > new Date(a.created_at).getTime() ? b : a))
    : null;

  const usage = hasDocuments ? agentStatus?.usage ?? null : null;
  const limit = usage?.limit ?? KNOWLEDGE_CHAR_LIMIT;
  const overBy = usage ? usage.total - usage.limit : 0;

  // What the chosen files would bring the knowledge base to, as far as the browser can tell.
  // Each document also carries a short label ("[Knowledge Item 3 - name]:") in the agent's instructions.
  const pending = picks.filter((p) => p.state !== "done");
  const pdfsChosen = pending.some((p) => !TEXT_FILE.test(p.file.name));
  const base = usage?.total ?? (hasDocuments ? null : 0);
  const projected =
    base === null ? null : pending.reduce((sum, p) => sum + (p.chars === null ? 0 : p.chars + p.title.length + 26), base);
  const projectedOver = projected !== null && projected > limit;

  // After an upload that left the knowledge base over the limit, the banner says so in numbers.
  function bannerText(m: Status) {
    if (!m.uploaded?.length || overBy <= 0 || !usage) return m.text;
    const failedToo = m.failed?.length ? ` ${listOf(m.failed)} failed: see why below.` : "";
    if (usage.lookup) {
      return `Uploaded ${listOf(m.uploaded)}. Your knowledge base is now ${number(usage.total)} of ${number(limit)} characters, more than fits in the agent's prompt. ${whatIsCut(usage)}${failedToo}`;
    }
    return `Uploaded ${listOf(m.uploaded)}, but your knowledge base is now ${number(usage.total)} of ${number(limit)} characters: ${number(overBy)} over. ${whatIsCut(usage)}${failedToo}`;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-ink">
              {hasDocuments || loading ? "Your documents" : "Upload Business Documents"}
            </h3>
            <p className="mt-1 text-xs text-muted">
              {hasDocuments ? (
                <>
                  <strong className="text-ink">{employeeName}</strong> answers callers from these. Add another whenever your prices, products or policies change.
                </>
              ) : (
                <>
                  Upload brochures, price lists, catalogues, or policy PDFs. <strong className="text-ink">{employeeName}</strong> uses them to answer callers.
                </>
              )}
            </p>
          </div>
          {hasDocuments && (
            <button
              type="button"
              onClick={() => {
                if (uploadOpen) {
                  clearSelection();
                  setStatusMessage((m) => (m?.isError ? null : m));
                } else {
                  setStatusMessage(null);
                }
                setUploadOpen(!uploadOpen);
              }}
              disabled={isUploading}
              aria-expanded={uploadOpen}
              aria-controls={uploadPanelId}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer"
            >
              {uploadOpen ? "Cancel" : "+ Upload another document"}
            </button>
          )}
        </div>

        {hasDocuments && newest && usage && overBy > 0 && usage.lookup ? (
          <div className="mt-4 space-y-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-300">
            <p>
              Your knowledge base has {documents.length} {documents.length === 1 ? "document" : "documents"}, more than fits in the agent&apos;s
              prompt:{" "}
              <strong>
                {number(usage.total)} of {number(limit)} characters.
              </strong>{" "}
              {whatIsCut(usage)}
            </p>
            <p className="text-xs">For the quickest answers, keep what callers ask most in the oldest documents, which the agent has to hand.</p>
          </div>
        ) : hasDocuments && newest && usage && overBy > 0 ? (
          <div className="mt-4 space-y-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-300">
            <p>
              <span className="font-bold">!</span> Your knowledge base has {documents.length}{" "}
              {documents.length === 1 ? "document" : "documents"}, more than the agent can take:{" "}
              <strong>
                {number(usage.total)} of {number(limit)} characters: {number(overBy)} over.
              </strong>{" "}
              {whatIsCut(usage)}
            </p>
            <p className="text-xs">{fitAdvice(limit)}</p>
          </div>
        ) : hasDocuments && newest ? (
          <p className="mt-4 rounded-xl border border-accent/20 bg-accent-soft/60 px-4 py-3 text-sm text-ink">
            <span className="font-bold text-accent">✓</span> Your knowledge base has{" "}
            {documents.length === 1 ? (
              <>
                1 document: <strong>{newest.name}</strong> (uploaded {uploadedOn(newest.created_at)})
              </>
            ) : (
              <>
                {documents.length} documents. The newest, <strong>{newest.name}</strong>, was uploaded {uploadedOn(newest.created_at)}.
              </>
            )}
            {usage ? (
              <span className="text-muted">
                {" "}
                · {number(usage.total)} of {number(limit)} characters used
              </span>
            ) : null}
          </p>
        ) : null}

        {loading && !hasDocuments && <div className="mt-4 h-24 animate-pulse rounded-2xl bg-background" aria-busy="true" />}

        {!loading && (!hasDocuments || uploadOpen) && (
          <div id={uploadPanelId}>
            {/* Drag and drop zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!isUploading && e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
              }}
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className={`relative mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center cursor-pointer transition-colors ${
                picks.length ? "p-5" : "p-8"
              } ${
                isDragging
                  ? "border-accent bg-accent-soft/30"
                  : picks.length
                  ? "border-accent/60 bg-accent-soft/20"
                  : "border-border hover:border-accent/60 bg-background/50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json"
                onChange={(e) => {
                  if (e.target.files?.length) addFiles(e.target.files);
                  // The files are kept in state, so picking the same ones again still fires onChange.
                  e.target.value = "";
                }}
                className="hidden"
              />

              {picks.length ? (
                <p className="text-sm font-semibold text-ink">
                  {picks.length} {picks.length === 1 ? "file" : "files"} chosen.{" "}
                  <span className="font-normal text-muted">Click or drop here to add more.</span>
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent text-xl">
                    ↑
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Click to browse or drag and drop files here
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      PDF, TXT, Markdown or CSV, up to 10MB each. You can choose several at once.
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      All your documents together can hold up to {number(limit)} characters.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* The chosen files, each with its own Display Name */}
            {picks.length > 0 && (
              <ul className="mt-4 space-y-2">
                {picks.map((p) => (
                  <li
                    key={p.key}
                    className={`rounded-xl border p-3 ${p.state === "failed" ? "border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/40" : "border-border bg-background"}`}
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] sm:items-end">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">📄 {p.file.name}</p>
                        <p className="text-[11px] text-muted">
                          {(p.file.size / 1024).toFixed(1)} KB •{" "}
                          {!TEXT_FILE.test(p.file.name)
                            ? "PDF: measured after upload"
                            : p.chars === null
                            ? "Measuring…"
                            : p.chars === 0
                            ? "Empty file: it will be refused"
                            : `${number(p.chars)} characters`}
                        </p>
                      </div>
                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Document Display Name
                        </span>
                        <input
                          type="text"
                          value={p.title}
                          onChange={(e) => updatePick(p.key, { title: e.target.value })}
                          disabled={isUploading || p.state === "done"}
                          className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink outline-hidden focus:border-accent disabled:opacity-60"
                          placeholder="e.g. Products & Price List"
                        />
                      </label>
                      <div className="flex items-center justify-end gap-2 sm:pb-1">
                        {/* The file being sent shows no label: the Upload button below already says "Uploading…". */}
                        {p.state === "done" ? (
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">✓ Uploaded</span>
                        ) : p.state === "failed" ? (
                          <span className="text-[11px] font-semibold text-red-700 dark:text-red-300">Failed</span>
                        ) : isUploading && p.state === "ready" ? (
                          <span className="text-[11px] text-muted">Waiting</span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setPicks((all) => all.filter((x) => x.key !== p.key))}
                          disabled={isUploading}
                          aria-label={`Remove ${p.file.name}`}
                          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer disabled:opacity-50"
                        >
                          ✕ Remove
                        </button>
                      </div>
                    </div>
                    {p.state === "failed" && p.error ? <p className="mt-2 text-xs text-red-700 dark:text-red-300">{p.error}</p> : null}
                  </li>
                ))}
              </ul>
            )}

            {/* Will it fit? Checked before upload for text files; only the server can measure a PDF */}
            {isUploading || !pending.length ? null : base !== null && base > limit ? (
              <div className="mt-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-300">
                <p className="font-semibold">
                  Your knowledge base is already {number(base)} of {number(limit)} characters: {number(base - limit)} over. Documents
                  reach the agent oldest first, so nothing you upload now will reach it. Make room first: see above.
                </p>
              </div>
            ) : projectedOver && projected !== null ? (
              <div className="mt-3 space-y-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-300">
                <p className="font-semibold">
                  {pending.length === 1 ? "This file brings" : "These files bring"} your knowledge base to about {number(projected)} of{" "}
                  {number(limit)} characters: {number(projected - limit)} over. Documents reach the agent oldest first, so the end of
                  what you upload now will be cut.
                  {pdfsChosen ? " PDFs are measured only after upload, so it may be more." : ""}
                </p>
                <p>{fitAdvice(limit)}</p>
              </div>
            ) : projected !== null || pdfsChosen ? (
              <p className="mt-3 text-xs text-muted">
                {projected !== null ? `After upload: about ${number(projected)} of ${number(limit)} characters.` : ""}
                {pdfsChosen
                  ? `${projected !== null ? " " : ""}PDFs are measured only after upload${projected !== null ? ", so they are not counted yet" : ""}.`
                  : ""}
              </p>
            ) : null}

            {pending.length > 0 && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={isUploading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-surface shadow-sm hover:bg-accent/90 disabled:opacity-50 cursor-pointer sm:w-auto"
                >
                  {isUploading ? (
                    <>
                      <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      {progress && progress.of > 1 ? `Uploading ${progress.at} of ${progress.of}…` : "Uploading…"}
                    </>
                  ) : pending.length === 1 ? (
                    <>Upload document →</>
                  ) : (
                    <>Upload {pending.length} documents →</>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Status banner */}
        {statusMessage && (
          <div
            className={`mt-4 rounded-xl p-4 text-xs border space-y-2.5 ${
              statusMessage.isError || (statusMessage.uploaded?.length && overBy > 0 && !usage?.lookup)
                ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60"
                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60"
            }`}
          >
            <p className="font-semibold">{bannerText(statusMessage)}</p>
            {!statusMessage.isError && onProceedToCall && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onProceedToCall}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-bold text-surface shadow-2xs hover:bg-accent/90 transition-all cursor-pointer"
                >
                  <span>📞</span>
                  <span>Continue to Outbound Voice Calling →</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* The documents themselves, each to open, edit or delete */}
      {documents.length > 0 && (
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                <span>🗄️</span>
                <span>Uploaded documents</span>
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-accent-soft border border-accent/20 px-2.5 py-1 text-xs font-semibold text-accent">
                {documents.length} {documents.length === 1 ? "document" : "documents"}
              </span>
            </div>
          </div>

          <KnowledgeMeter
            aiEmployeeId={aiEmployeeId}
            refreshKey={documents.map((d) => `${d.id}:${d.updated_at}`).join("|")}
            onStatus={setAgentStatus}
          />

          <div className="space-y-3">
            {documents.map((doc) => {
              const isExpanded = expandedDocId === doc.id;
              const item = usage?.items.find((i) => i.id === doc.id);
              const memory: DocumentMemory | null = item ? { ...item, lookup: Boolean(usage?.lookup) } : null;
              return (
                <div
                  key={doc.id}
                  className="rounded-xl border border-border bg-background p-4 text-xs transition-all hover:border-accent/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg">
                        {doc.source_type === "voice_transcript" ? "🎙️" : "📄"}
                      </span>
                      <div>
                        <span className="font-semibold text-ink text-sm">{doc.name}</span>
                        {memory ? (
                          <span className={`ml-2 inline-block rounded-full border px-2 py-0.5 align-middle text-[10px] font-semibold ${MEMORY_CHIP[memory.sent].className}`}>
                            {MEMORY_CHIP[memory.sent].text}
                          </span>
                        ) : null}
                        <p className="text-[11px] text-muted mt-0.5">
                          {documentKind(doc)} • Added {uploadedOn(doc.created_at)}
                          {metadataText(doc, "uploaded_by") ? ` by ${metadataText(doc, "uploaded_by")}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedDocId(isExpanded ? null : doc.id);
                          setOpenEditing(false);
                          setEditingDocId(null);
                        }}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-accent-soft hover:text-accent cursor-pointer"
                      >
                        {isExpanded ? "Close" : "Open"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDocId(null);
                          setExpandedDocId(doc.id);
                          setOpenEditing(true);
                        }}
                        disabled={(isExpanded && openEditing) || editingDocId === doc.id}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-accent-soft hover:text-accent cursor-pointer disabled:opacity-50"
                      >
                        Edit
                      </button>
                      {onDeleteDocument && (
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc.id)}
                          className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-2.5 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>



                  {editingDocId === doc.id && (
                    <div className="mt-3 space-y-2 border-t border-border pt-3">
                      <input
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        aria-label="Title"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink outline-hidden focus:border-accent"
                      />
                      <textarea
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        rows={14}
                        aria-label="Text"
                        className="w-full rounded-lg border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink outline-hidden focus:border-accent"
                      />
                      {editError ? <p className="text-[11px] text-warn">{editError}</p> : null}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={saveEdit}
                          disabled={savingEdit || !draftName.trim() || !draftText.trim()}
                          className="rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-surface hover:bg-accent/90 disabled:opacity-50 cursor-pointer"
                        >
                          {savingEdit ? "Saving…" : "Save changes"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDocId(null)}
                          disabled={savingEdit}
                          className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-semibold text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Expanded: the document laid out as a dashboard */}
                  {isExpanded && (
                    <div className="mt-3 border-t border-border pt-4">
                      <KnowledgeDocumentView
                        documentId={doc.id}
                        name={doc.name}
                        rawText={doc.raw_text}
                        memory={memory}
                        editing={openEditing}
                        onEditingChange={setOpenEditing}
                        onSaved={() => {
                          setStatusMessage({ text: `✓ Saved "${doc.name}". Calls use the new version from now on.`, isError: false });
                          onUploadSuccess();
                        }}
                        onEditText={() => startEditing(doc)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
