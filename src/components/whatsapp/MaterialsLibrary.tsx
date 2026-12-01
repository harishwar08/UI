"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { MaterialView } from "@/lib/data/whatsapp";
import { createClient } from "@/lib/supabase/client";
import { MATERIAL_TYPES, WHATSAPP_BUCKET } from "@/lib/whatsapp/materials";

// Photos are shrunk in the browser: WhatsApp shows them small, and a phone photo is often over its 5 MB limit.
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(`${file.name} isn't a photo this browser can open. Use a JPG or PNG.`);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(`Could not prepare ${file.name}.`))), "image/jpeg", JPEG_QUALITY)
  );
}

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

/** Uploads one file straight to storage with a one-time link, then adds it to the library. */
async function uploadMaterial(businessId: string, file: File): Promise<MaterialView> {
  const blob = file.type.startsWith("image/") ? await toJpeg(file) : file;
  const mimeType = file.type.startsWith("image/") ? "image/jpeg" : file.type;
  const type = MATERIAL_TYPES[mimeType];
  if (!type) throw new Error(`${file.name}: upload a photo, a PDF or an MP4 video.`);
  if (blob.size > type.maxBytes) throw new Error(`${file.name} is over ${type.maxBytes / 1024 / 1024} MB, WhatsApp's limit.`);

  const { path, token } = await post("/api/whatsapp/assets/upload-url", { businessId, mimeType, size: blob.size });
  const supabase = createClient();
  if (!supabase) throw new Error("Uploads aren't available right now.");
  const { error } = await supabase.storage.from(WHATSAPP_BUCKET).uploadToSignedUrl(path, token, blob, { contentType: mimeType });
  if (error) throw new Error(`${file.name}: ${error.message}`);
  const { asset } = await post("/api/whatsapp/assets", { businessId, path, fileName: file.name });
  return asset;
}

const KIND_LABEL: Record<MaterialView["kind"], string> = { image: "Photo", document: "PDF", video: "Video" };

function MaterialRow({
  asset,
  canManage,
  first,
  last,
  onChanged,
}: {
  asset: MaterialView;
  canManage: boolean;
  first: boolean;
  last: boolean;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  const [title, setTitle] = useState(asset.title);
  const [tags, setTags] = useState(asset.tags.join(", "));
  const [caption, setCaption] = useState(asset.caption ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = title !== asset.title || tags !== asset.tags.join(", ") || caption !== (asset.caption ?? "");

  async function change(body: Record<string, unknown>, method = "PATCH") {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/whatsapp/assets/${asset.id}`, body, method);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (await confirm({ title: `Remove ${asset.title}?`, confirmLabel: "Remove", tone: "danger" })) change({}, "DELETE");
  }

  const input = "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-ink outline-hidden focus:border-accent disabled:opacity-70";
  const small = "rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-accent disabled:opacity-40";

  return (
    <li className={`flex flex-col gap-3 p-4 sm:flex-row ${asset.enabled ? "" : "opacity-60"}`}>
      <div className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-background sm:w-32">
        {asset.kind === "image" && asset.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
          <img src={asset.url} alt={asset.title} className="h-full w-full object-cover" />
        ) : asset.url ? (
          <a href={asset.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-accent hover:underline">
            Open {KIND_LABEL[asset.kind]}
          </a>
        ) : (
          <span className="text-xs text-muted">{KIND_LABEL[asset.kind]}</span>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!canManage} aria-label="Name" className={input} />
        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          disabled={!canManage}
          placeholder="Words callers might use, e.g. 3BHK, floor plan, price list"
          aria-label="Tags"
          className={input}
        />
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          disabled={!canManage}
          placeholder="Caption sent with it (optional)"
          aria-label="Caption"
          className={input}
        />
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            {dirty ? (
              <button type="button" disabled={busy || !title.trim()} onClick={() => change({ title, tags, caption })} className={`${small} border-accent text-accent`}>
                Save
              </button>
            ) : null}
            {asset.kind !== "video" ? (
              <label className="flex items-center gap-1.5 text-xs text-foreground">
                <input type="checkbox" checked={asset.is_default} disabled={busy} onChange={(e) => change({ isDefault: e.target.checked })} />
                Send when the caller just wants &ldquo;details&rdquo;
              </label>
            ) : null}
            <label className="flex items-center gap-1.5 text-xs text-foreground">
              <input type="checkbox" checked={asset.enabled} disabled={busy} onChange={(e) => change({ enabled: e.target.checked })} />
              On
            </label>
            <span className="flex-1" />
            <button type="button" disabled={busy || first} onClick={() => change({ move: "up" })} className={small} aria-label="Move up">
              ↑
            </button>
            <button type="button" disabled={busy || last} onClick={() => change({ move: "down" })} className={small} aria-label="Move down">
              ↓
            </button>
            <button type="button" disabled={busy} onClick={remove} className={`${small} text-danger`}>
              Remove
            </button>
          </div>
        ) : null}
        {error ? <p className="text-xs text-danger">{error}</p> : null}
      </div>
    </li>
  );
}

/**
 * The photos, brochures and videos the AI employee can send after a call. Tags are the words a
 * caller might use ("3BHK", "price list"): the follow-up sends what they asked for by name, or the
 * files marked for "details" when they named nothing in particular.
 */
export function MaterialsLibrary({ businessId, materials, canManage }: { businessId: string; materials: MaterialView[]; canManage: boolean }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const failed: string[] = [];
    for (const file of Array.from(files)) {
      setUploading(file.name);
      try {
        await uploadMaterial(businessId, file);
      } catch (err) {
        failed.push((err as Error).message);
      }
    }
    setUploading(null);
    setErrors(failed);
    if (picker.current) picker.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="rounded-xl border border-dashed border-border bg-surface/50 p-5 text-center">
          <input
            ref={picker}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4"
            className="hidden"
            onChange={(e) => upload(e.target.files)}
          />
          <button
            type="button"
            disabled={Boolean(uploading)}
            onClick={() => picker.current?.click()}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50"
          >
            {uploading ? `Uploading ${uploading}…` : "Add photos, brochures or videos"}
          </button>
          <p className="mt-2 text-xs text-muted">Photos (shrunk for WhatsApp), PDFs up to 16 MB, MP4 videos up to 16 MB.</p>
          {errors.map((error) => (
            <p key={error} className="mt-1 text-xs text-danger">
              {error}
            </p>
          ))}
        </div>
      ) : null}

      {materials.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {materials.map((asset, i) => (
            <MaterialRow
              key={`${asset.id}:${asset.updated_at}`}
              asset={asset}
              canManage={canManage}
              first={i === 0}
              last={i === materials.length - 1}
              onChanged={() => router.refresh()}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing here yet. Add the photos and brochures you&apos;d send a customer who asks.</p>
      )}
    </div>
  );
}
