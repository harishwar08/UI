"use client";

import { useEffect, useState } from "react";

import type { KnowledgeView, ViewSection } from "@/lib/rag/knowledge-view";
import { isProductTable, productName, rowPhotoKey } from "@/lib/rag/product-photos";

import { KnowledgeViewEditor } from "./KnowledgeViewEditor";
import { ProductPhotoSlot, type PhotoLinks } from "./ProductPhoto";

/**
 * How much of the document is in the agent's memory (knowledge-bundle.ts), and whether the
 * agent looks the rest up during calls.
 */
export type DocumentMemory = { chars: number; sentChars: number; sent: "all" | "part" | "none"; lookup: boolean };

type Props = {
  documentId: string;
  name: string;
  rawText: string;
  // Unknown until the agent's knowledge usage has loaded.
  memory?: DocumentMemory | null;
  // Controlled by the list, so its Edit button can open this straight into editing.
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  // After a save, so the list picks up the new title and text.
  onSaved: () => void;
  onEditText: () => void;
};

// Static class names, so Tailwind keeps them: 5 or 6 headline cards sit as two rows of 3, not 4 + 2.
const FACT_COLUMNS = ["", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"];
function factColumns(count: number): string {
  return FACT_COLUMNS[count <= 4 ? count : count <= 6 ? 3 : 4];
}

function isWide(s: ViewSection): boolean {
  return s.kind === "table" || s.kind === "faq" || (s.kind === "list" && s.items.length > 8);
}

/**
 * Which sections span both columns. Wide ones always do; a half-width card also does
 * when nothing could sit beside it (a wide card or the end comes next), so the
 * two-column grid never leaves a hole while keeping the document's order.
 */
function sectionSpans(sections: ViewSection[]): boolean[] {
  const spans: boolean[] = [];
  let rightSlotFree = false;
  sections.forEach((s, i) => {
    if (isWide(s)) {
      spans.push(true);
      rightSlotFree = false;
    } else if (rightSlotFree) {
      spans.push(false);
      rightSlotFree = false;
    } else {
      const next = sections[i + 1];
      const alone = !next || isWide(next);
      spans.push(alone);
      rightSlotFree = !alone;
    }
  });
  return spans;
}

async function fetchView(documentId: string, rebuild = false): Promise<KnowledgeView> {
  const res = await fetch(`/api/rag/documents/view?id=${documentId}${rebuild ? "&rebuild=1" : ""}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.view) throw new Error(data.error ?? "Could not build the readable view.");
  return data.view;
}

type Photos = { links: PhotoLinks; canEdit: boolean };

async function fetchPhotos(documentId: string): Promise<Photos> {
  const res = await fetch(`/api/rag/documents/photos?id=${documentId}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Could not load the photos.");
  return { links: data.photos ?? {}, canEdit: Boolean(data.canEdit) };
}

/** What a product table needs to show and change its photos. */
type PhotoContext = Photos & { documentId: string; onChange: (photoKey: string, url: string | null) => void };

/**
 * One knowledge document as a dashboard: headline numbers on top, then each part
 * of the document as facts, a table, a list or questions. The original text stays
 * one click away, and is what calls actually use.
 */
export function KnowledgeDocumentView({
  documentId,
  name,
  rawText,
  memory,
  editing,
  onEditingChange,
  onSaved,
  onEditText,
}: Props) {
  const [view, setView] = useState<KnowledgeView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [showText, setShowText] = useState(false);
  const [photos, setPhotos] = useState<Photos>({ links: {}, canEdit: false });
  // Bumped after anything that can move photos (a rebuild or a save), so they are read again.
  const [photosVersion, setPhotosVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchView(documentId).then(
      (v) => {
        if (cancelled) return;
        setView(v);
        setBusy(false);
      },
      (err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setBusy(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  // After the view, since building or saving it is what moves photos to renamed products.
  const viewReady = Boolean(view);
  useEffect(() => {
    if (!viewReady) return;
    let cancelled = false;
    fetchPhotos(documentId).then(
      (p) => !cancelled && setPhotos(p),
      (err: Error) => console.warn(err.message)
    );
    return () => {
      cancelled = true;
    };
  }, [documentId, viewReady, photosVersion]);

  const photoContext: PhotoContext = {
    ...photos,
    documentId,
    onChange: (photoKey, url) =>
      setPhotos((p) => {
        const links = { ...p.links };
        if (url) links[photoKey] = url;
        else delete links[photoKey];
        return { ...p, links };
      }),
  };

  async function rebuild() {
    setBusy(true);
    setError("");
    try {
      setView(await fetchView(documentId, true));
      setPhotosVersion((v) => v + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // With no view to show, or part of the document outside the agent's memory, the original text
  // opens by default: only it can show the exact place the memory ends.
  const cut = Boolean(memory && memory.sent !== "all");
  const textVisible = showText !== (Boolean(!view && error) || cut);
  const spans = view ? sectionSpans(view.sections) : [];

  if (busy && !view) {
    return (
      <div className="space-y-3" aria-busy="true">
        <p className="text-xs text-muted">
          Reading the document and laying it out… A long document can take up to a minute, the first time only.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-background" />
          ))}
        </div>
        <div className="h-40 animate-pulse rounded-xl bg-background" />
      </div>
    );
  }

  if (editing && view) {
    return (
      <KnowledgeViewEditor
        documentId={documentId}
        name={name}
        view={view}
        photos={photos.links}
        onSaved={(saved) => {
          setView(saved);
          setPhotosVersion((v) => v + 1);
          onEditingChange(false);
          onSaved();
        }}
        onCancel={() => onEditingChange(false)}
        onEditText={onEditText}
      />
    );
  }

  return (
    <div className="space-y-5">
      {memory ? <MemoryNote memory={memory} /> : null}
      {view ? (
        <>
          {view.headline ? <p className="text-sm text-foreground">{view.headline}</p> : null}

          {view.facts.length ? (
            <div className={`grid grid-cols-2 gap-3 ${factColumns(view.facts.length)}`}>
              {view.facts.map((f, i) => (
                <div key={i} className="rounded-xl border border-border bg-surface p-3 shadow-xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{f.label}</p>
                  <p className="mt-1 break-words text-base font-semibold leading-snug text-ink">{f.value}</p>
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            {view.sections.map((s, i) => (
              <SectionCard key={`${i}-${s.title}`} section={s} wide={spans[i]} photos={photoContext} />
            ))}
          </div>
        </>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-border bg-background p-3 text-xs text-warn">
          {error} The original text is below.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {view ? (
          <button
            type="button"
            onClick={() => onEditingChange(true)}
            className="rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-surface hover:bg-accent/90"
          >
            Edit
          </button>
        ) : (
          <button
            type="button"
            onClick={onEditText}
            className="rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-surface hover:bg-accent/90"
          >
            Edit as plain text
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowText((v) => !v)}
          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent"
        >
          {textVisible ? "Hide original text" : "Show original text"}
        </button>
        <button
          type="button"
          onClick={rebuild}
          disabled={busy}
          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent disabled:opacity-50"
        >
          {busy ? "Rebuilding…" : "Rebuild this view"}
        </button>
        <span className="text-[11px] text-muted">
          {cut ? "The line in the original text shows where the agent's memory ends." : "The agent reads the original text on every call."}
        </span>
      </div>

      {textVisible ? <OriginalText rawText={rawText} memory={cut && memory ? memory : null} /> : null}
    </div>
  );
}

const number = (n: number) => n.toLocaleString("en-IN");

/** Whether the agent knows all of the document, part of it or none, in plain words. */
export function MemoryNote({ memory }: { memory: DocumentMemory }) {
  const rest = memory.lookup
    ? "the agent looks it up during the call when a caller asks, which takes about a second longer"
    : "the agent doesn't know it";
  if (memory.sent === "all") {
    return (
      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
        ✓ The agent knows all of this document: every line of it is in the agent&apos;s memory on every call.
      </p>
    );
  }
  if (memory.sent === "part") {
    const share = Math.floor((memory.sentChars / memory.chars) * 100);
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
        <strong>The agent knows the first {share}% of this document</strong> ({number(memory.sentChars)} of {number(memory.chars)} characters). A line in
        the original text below shows where its memory ends. For anything after the line, {rest}.
      </p>
    );
  }
  return (
    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
      <strong>None of this document fits in the agent&apos;s memory.</strong> For anything in it, {rest}.
    </p>
  );
}

/** The document as the agent reads it, with a line where the agent's memory ends when it is cut. */
export function OriginalText({ rawText, memory }: { rawText: string; memory: DocumentMemory | null }) {
  // The agent's copy is trimmed first (knowledge-bundle.ts), so its count starts after any leading blank lines.
  const at = memory ? rawText.length - rawText.trimStart().length + memory.sentChars : rawText.length;
  return (
    <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink">
      {rawText.slice(0, at)}
      {memory ? (
        <>
          <span
            role="separator"
            className="my-2 block border-t-2 border-dashed border-amber-500 pt-1 font-sans text-[11px] font-semibold text-amber-800 dark:text-amber-300"
          >
            The agent&apos;s memory ends here. {memory.lookup ? "Below this line: looked up during calls." : "Below this line: the agent doesn't know it."}
          </span>
          <span className="text-muted">{rawText.slice(at)}</span>
        </>
      ) : null}
    </pre>
  );
}

function SectionCard({ section: s, wide, photos }: { section: ViewSection; wide: boolean; photos: PhotoContext }) {
  return (
    <section className={`rounded-xl border border-border bg-surface p-4 shadow-xs ${wide ? "md:col-span-2" : ""}`}>
      <h5 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <span className="h-4 w-1 rounded-full bg-accent" aria-hidden="true" />
        {s.title}
      </h5>
      <SectionBody section={s} wide={wide} photos={photos} />
    </section>
  );
}

function SectionBody({ section: s, wide, photos }: { section: ViewSection; wide: boolean; photos: PhotoContext }) {
  switch (s.kind) {
    case "facts":
      return (
        <dl className="divide-y divide-border text-sm">
          {s.items.map((f, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
              <dt className="text-muted">{f.label}</dt>
              <dd className="text-right font-medium text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "list": {
      // Short items read best as tags; longer ones as a list.
      const short = s.items.every((item) => item.length <= 40);
      return short ? (
        <ul className="flex flex-wrap gap-2">
          {s.items.map((item, i) => (
            <li key={i} className="rounded-full border border-border bg-background px-3 py-1 text-xs text-ink">
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <ul className={`grid gap-2 text-sm text-foreground ${wide && s.items.length > 3 ? "sm:grid-cols-2" : ""}`}>
          {s.items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    }
    case "table": {
      // Price lists get a photo per product, shared by its variants.
      const withPhotos = isProductTable(s);
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                {withPhotos ? (
                  <th className="w-16 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Photo</th>
                ) : null}
                {s.columns.map((c, ci) => (
                  <th key={ci} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((row, i) => {
                const photoKey = withPhotos ? rowPhotoKey(s, row) : null;
                return (
                  <tr key={i} className="border-b border-border last:border-0 even:bg-background">
                    {withPhotos ? (
                      <td className="px-3 py-2 align-top">
                        {photoKey ? (
                          <ProductPhotoSlot
                            documentId={photos.documentId}
                            photoKey={photoKey}
                            product={productName(s, row)}
                            url={photos.links[photoKey]}
                            canEdit={photos.canEdit}
                            onChange={photos.onChange}
                          />
                        ) : null}
                      </td>
                    ) : null}
                    {row.map((cell, j) => (
                      <td key={j} className={`px-3 py-2 align-top ${j === 0 ? "font-medium text-ink" : "text-foreground"}`}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    case "faq":
      return (
        <div className="divide-y divide-border">
          {s.items.map((item, i) => (
            <details key={i} className="group py-2">
              <summary className="cursor-pointer list-none text-sm font-medium text-ink marker:hidden">
                <span className="mr-2 inline-block text-accent transition group-open:rotate-90">›</span>
                {item.q}
              </summary>
              <p className="mt-1.5 pl-5 text-sm text-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      );
    case "text":
      return <p className="text-sm leading-relaxed text-foreground">{s.text}</p>;
  }
}
