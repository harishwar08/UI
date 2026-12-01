import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

import type { Database } from "@/lib/database.types";

import type { ViewSection } from "./knowledge-view";
import { photoCarryOver, productKeys } from "./product-photos";

type AdminClient = SupabaseClient<Database>;
type Doc = { id: string; business_id: string };

/**
 * Product photos live in a private Storage bucket, one file per product at
 * <business>/<document>/<photo key>.webp, read and written only through our own routes with
 * the service role. Pages get short-lived signed links, never the bucket itself.
 */
const BUCKET = "knowledge-photos";
const SIGNED_URL_SECONDS = 30 * 60;
const MAX_STORED_BYTES = 200 * 1024;
// Largest side and WebP quality, tried in turn until the photo is under MAX_STORED_BYTES.
const ENCODINGS = [
  [800, 80],
  [800, 70],
  [640, 65],
  [512, 60],
] as const;

const folder = (doc: Doc) => `${doc.business_id}/${doc.id}`;
const filePath = (doc: Doc, key: string) => `${folder(doc)}/${key}.webp`;
const missingBucket = (error: { message?: string } | null) => !!error && /bucket not found/i.test(error.message ?? "");

/** The bucket is made on the first upload, so no migration or dashboard step is needed. */
async function createBucket(supabase: AdminClient) {
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: MAX_STORED_BYTES * 2,
    allowedMimeTypes: ["image/webp"],
  });
  if (error && !/already exists/i.test(error.message)) throw new Error(`Could not set up photo storage: ${error.message}`);
}

/** The photo keys stored for a document. */
export async function storedPhotoKeys(supabase: AdminClient, doc: Doc): Promise<Set<string>> {
  const { data, error } = await supabase.storage.from(BUCKET).list(folder(doc), { limit: 1000 });
  if (missingBucket(error)) return new Set();
  if (error) throw new Error(error.message);
  return new Set((data ?? []).filter((f) => f.name.endsWith(".webp")).map((f) => f.name.slice(0, -".webp".length)));
}

/** Signed links to a document's photos, by photo key. */
export async function photoLinks(supabase: AdminClient, doc: Doc, keys: Iterable<string>): Promise<Record<string, string>> {
  const list = [...keys];
  if (!list.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(
    list.map((key) => filePath(doc, key)),
    SIGNED_URL_SECONDS
  );
  if (error) throw new Error(error.message);
  const links: Record<string, string> = {};
  (data ?? []).forEach((item, i) => {
    if (item.signedUrl) links[list[i]] = item.signedUrl;
  });
  return links;
}

/** A JPG, PNG or WebP photo as a small WebP, or null when the file isn't one of those images. */
async function toWebp(input: Buffer): Promise<Buffer | null> {
  const meta = await sharp(input).metadata().catch(() => null);
  if (!meta || !["jpeg", "png", "webp"].includes(meta.format ?? "")) return null;
  let smallest: Buffer | null = null;
  for (const [side, quality] of ENCODINGS) {
    smallest = await sharp(input, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize(side, side, { fit: "inside", withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (smallest.length <= MAX_STORED_BYTES) break;
  }
  return smallest;
}

/** Resizes and stores a product's photo, replacing any it had. Returns a signed link to it. */
export async function savePhoto(
  supabase: AdminClient,
  doc: Doc,
  key: string,
  input: Buffer
): Promise<{ url: string } | { error: string }> {
  const webp = await toWebp(input).catch(() => null);
  if (!webp) return { error: "That file isn't a JPG, PNG or WebP photo." };

  const upload = () =>
    supabase.storage.from(BUCKET).upload(filePath(doc, key), webp, { contentType: "image/webp", upsert: true });
  let { error } = await upload();
  if (missingBucket(error)) {
    await createBucket(supabase);
    ({ error } = await upload());
  }
  if (error) return { error: `Could not save the photo: ${error.message}` };
  const links = await photoLinks(supabase, doc, [key]);
  return links[key] ? { url: links[key] } : { error: "The photo was saved, but could not be shown. Reload the page." };
}

export async function removePhoto(supabase: AdminClient, doc: Doc, key: string): Promise<string | null> {
  const { error } = await supabase.storage.from(BUCKET).remove([filePath(doc, key)]);
  return error && !missingBucket(error) ? error.message : null;
}

/**
 * Keeps photos with their products when a view changes: an edit renamed a model or a
 * section, or a rebuilt view titled a section differently (see photoCarryOver). A photo
 * whose product is gone stays stored, so it comes back if the product does.
 */
export async function carryPhotosOver(supabase: AdminClient, doc: Doc, before: ViewSection[] | null, after: ViewSection[]) {
  try {
    const stored = await storedPhotoKeys(supabase, doc);
    if (!stored.size) return;
    const moves = photoCarryOver(before, after, stored);
    const keys = productKeys(after);
    const sources = new Set<string>();
    for (const [to, from] of moves) {
      const { error } = await supabase.storage.from(BUCKET).copy(filePath(doc, from), filePath(doc, to));
      if (error) console.warn(`[Product photos] could not move ${from} to ${to}: ${error.message}`);
      else sources.add(from);
    }
    // A renamed product's old file goes; one another product still uses stays.
    const unused = [...sources].filter((key) => !keys.has(key)).map((key) => filePath(doc, key));
    if (unused.length) await supabase.storage.from(BUCKET).remove(unused);
  } catch (err) {
    console.warn(`[Product photos] could not carry photos over for ${doc.id}: ${(err as Error).message}`);
  }
}

/** Removes every photo of a document, when the document is deleted. */
export async function removeDocumentPhotos(supabase: AdminClient, doc: Doc) {
  try {
    const keys = await storedPhotoKeys(supabase, doc);
    if (keys.size) await supabase.storage.from(BUCKET).remove([...keys].map((key) => filePath(doc, key)));
  } catch (err) {
    console.warn(`[Product photos] could not remove the photos of ${doc.id}: ${(err as Error).message}`);
  }
}

/** Removes every photo of a business, when the client is deleted. */
export async function removeBusinessPhotos(supabase: AdminClient, businessId: string) {
  const { data, error } = await supabase.storage.from(BUCKET).list(businessId, { limit: 1000 });
  if (error) return;
  // Folders (one per document) list with no id.
  for (const entry of data ?? []) if (!entry.id) await removeDocumentPhotos(supabase, { id: entry.name, business_id: businessId });
}
