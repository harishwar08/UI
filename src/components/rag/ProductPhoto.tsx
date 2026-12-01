"use client";

import { useEffect, useRef, useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import { PHOTO_MAX_UPLOAD_BYTES, PHOTO_TYPES } from "@/lib/rag/product-photos";

/** Signed links to a document's product photos, by photo key. */
export type PhotoLinks = Record<string, string>;

// Phone photos often run past the 4.5 MB a serverless request may carry, so big ones are
// shrunk here before upload; the server still makes the final small WebP.
const SHRINK_ABOVE_BYTES = 3 * 1024 * 1024;
const SHRINK_TO_SIDE = 2000;

async function shrinkForUpload(file: File): Promise<Blob> {
  if (file.size <= SHRINK_ABOVE_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, SHRINK_TO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9))) ?? file;
  } catch {
    return file;
  }
}

function CameraIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function Photo({ url, alt, className }: { url: string; alt: string; className: string }) {
  // Private photos come as short-lived signed links, which the image optimiser can't usefully cache.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}

type Props = {
  documentId: string;
  photoKey: string;
  product: string;
  url?: string;
  canEdit: boolean;
  onChange: (photoKey: string, url: string | null) => void;
};

/**
 * A product's photo in a knowledge table: an empty tile until the owner adds one, then a
 * thumbnail that opens larger, with Replace and Remove for the owner. Every variant of the
 * model shows the same photo.
 */
export function ProductPhotoSlot({ documentId, photoKey, product, url, canEdit, onChange }: Props) {
  const confirm = useConfirm();
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  async function upload(file: File) {
    setError("");
    if (!PHOTO_TYPES.includes(file.type)) return setError("Use a JPG, PNG or WebP photo.");
    if (file.size > PHOTO_MAX_UPLOAD_BYTES) return setError("That photo is over 5 MB.");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("id", documentId);
      body.set("key", photoKey);
      body.set("photo", await shrinkForUpload(file), file.name);
      const res = await fetch("/api/rag/documents/photos", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error ?? "Could not upload the photo.");
      onChange(photoKey, data.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const confirmed = await confirm({
      title: `Remove the photo of ${product}?`,
      message: "Every variant of this product loses the photo. You can add one again any time.",
      confirmLabel: "Remove photo",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/rag/documents/photos?id=${documentId}&key=${encodeURIComponent(photoKey)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not remove the photo.");
      dialog.current?.close();
      onChange(photoKey, null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tile = "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg";
  const chooser = (
    <input
      ref={picker}
      type="file"
      accept={PHOTO_TYPES.join(",")}
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void upload(file);
      }}
    />
  );

  return (
    <div className="w-12">
      {url ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Photo of ${product}`}
          className={`${tile} border border-border bg-background transition hover:border-accent ${busy ? "opacity-50" : ""}`}
        >
          <Photo url={url} alt="" className="h-full w-full object-cover" />
        </button>
      ) : canEdit ? (
        <button
          type="button"
          onClick={() => picker.current?.click()}
          disabled={busy}
          aria-label={`Add a photo of ${product}`}
          className={`${tile} flex-col gap-0.5 border border-dashed border-border bg-background text-muted transition hover:border-accent hover:text-accent disabled:opacity-60`}
        >
          {busy ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
          ) : (
            <CameraIcon className="h-4 w-4" />
          )}
          <span className="text-[9px] font-semibold leading-none">{busy ? "Adding" : "Add photo"}</span>
        </button>
      ) : (
        <div className={`${tile} border border-border bg-background text-muted/50`} title="No photo yet">
          <CameraIcon className="h-4 w-4" />
        </div>
      )}
      {error && !open ? <p className="mt-1 w-28 text-[10px] leading-tight text-warn">{error}</p> : null}
      {canEdit ? chooser : null}

      {open && url ? (
        <dialog
          ref={dialog}
          onClose={() => setOpen(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
          aria-label={`Photo of ${product}`}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/45 dark:backdrop:bg-black/60"
        >
          <div className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-base font-semibold leading-snug text-ink">{product}</p>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                aria-label="Close"
                className="rounded-lg px-2 py-0.5 text-lg leading-none text-muted hover:bg-background hover:text-ink"
              >
                ×
              </button>
            </div>
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-background">
              <Photo url={url} alt={product} className="h-full w-full object-contain" />
            </div>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => picker.current?.click()}
                  disabled={busy}
                  className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-surface hover:bg-accent/90 disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Replace"}
                </button>
                <button
                  type="button"
                  onClick={remove}
                  disabled={busy}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink hover:border-danger hover:text-danger disabled:opacity-50"
                >
                  Remove
                </button>
                <span className="text-[11px] text-muted">JPG, PNG or WebP, up to 5 MB.</span>
              </div>
            ) : null}
            {error ? <p className="text-xs text-warn">{error}</p> : null}
          </div>
        </dialog>
      ) : null}
    </div>
  );
}

/** A product's photo in the editor: shown, not changed, since photos are added from the view. */
export function ProductPhotoPreview({ url, product }: { url?: string; product: string }) {
  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background text-muted/50"
      title={url ? `Photo of ${product}` : "No photo yet"}
    >
      {url ? <Photo url={url} alt={`Photo of ${product}`} className="h-full w-full object-cover" /> : <CameraIcon className="h-4 w-4" />}
    </div>
  );
}
