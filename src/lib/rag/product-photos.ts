import type { ViewSection } from "./knowledge-view";

/**
 * Product photos in a knowledge view: one per model, shared by all its variants (every
 * "iPhone 17 Pro Max" row shows the same photo). A photo is filed under a key made from the
 * section title and the product's name, so it survives the view being rebuilt. Shared by the
 * server, which stores the photos, and the view, which shows them. Photos are never part of
 * the document's text, so they never reach the agent.
 */

type Table = Extract<ViewSection, { kind: "table" }>;

// The column that names the product, and the one that tells apart products of the same name.
const NAME_COLUMN = /^(model|product|accessory|item|device)s?( name)?$/i;
const BRAND_COLUMN = /^(brand|make)$/i;
// Product lists carry a price; spec sheets, repairs and exchange values (also "Model" or "Phone" first) don't.
const PRICE_COLUMN = /\b(price|mrp|cost)\b/i;

export const PHOTO_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function nameColumns(s: Table): number[] | null {
  const name = s.columns.findIndex((c) => NAME_COLUMN.test(c.trim()));
  if (name < 0 || !s.columns.some((c) => PRICE_COLUMN.test(c))) return null;
  const brand = s.columns.findIndex((c) => BRAND_COLUMN.test(c.trim()));
  return brand < 0 ? [name] : [name, brand];
}

/** Whether a section is a list of products that can have photos, such as a price list. */
export function isProductTable(s: ViewSection): s is Table {
  return s.kind === "table" && nameColumns(s) !== null;
}

/** The product a row describes, e.g. "iPhone 17 Pro Max"; empty when the row names none. */
export function productName(s: Table, row: string[]): string {
  return (nameColumns(s) ?? [])
    .map((i) => (row[i] ?? "").trim())
    .filter(Boolean)
    .join(" · ");
}

const normal = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

// FNV-1a: the same short hash in the browser and on the server, with no crypto library.
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * A readable, file-safe slug with a hash of the whole name, so names that read alike
 * ("Pro" and "Pro+") or are in another script never share a photo.
 */
function slug(text: string): string {
  const name = normal(text);
  const readable = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return readable ? `${readable}-${hash(name)}` : hash(name);
}

/** The photo key of a product in a section, e.g. "apple-iphone-1x2y3z--iphone-17-pro-max-4a5b6c". */
export function photoKey(sectionTitle: string, product: string): string {
  return `${slug(sectionTitle)}--${slug(product)}`;
}

const productPart = (key: string) => key.slice(key.indexOf("--") + 2);

/** The key of a product row's photo, or null for a row that isn't a product. */
export function rowPhotoKey(s: ViewSection, row: string[]): string | null {
  if (!isProductTable(s)) return null;
  const name = productName(s, row);
  return name ? photoKey(s.title, name) : null;
}

/** Every product's photo key in a view. */
export function productKeys(sections: ViewSection[]): Set<string> {
  const keys = new Set<string>();
  for (const s of sections) {
    if (!isProductTable(s)) continue;
    for (const row of s.rows) {
      const key = rowPhotoKey(s, row);
      if (key) keys.add(key);
    }
  }
  return keys;
}

/**
 * Which stored photo each product of a new view should carry when its key changed: the
 * owner renamed the model or its section, or a rebuilt view titled a section differently.
 * Returns new key -> stored key, only for products that have no photo of their own.
 *
 * - Same place, new name: a product table in the same place (same title, or same position
 *   and columns) with the same number of rows pairs its rows in order. A changed name counts
 *   as a rename only when neither name is anywhere else in the other table, so reordered or
 *   swapped rows never trade photos.
 * - Same name, new section: a photo left without a product goes to the one product with the
 *   same name, when exactly one has it.
 */
export function photoCarryOver(
  before: ViewSection[] | null,
  after: ViewSection[],
  stored: ReadonlySet<string>
): Map<string, string> {
  const moves = new Map<string, string>();
  const wanted = (key: string | null): key is string => !!key && !stored.has(key) && !moves.has(key);

  after.forEach((a, index) => {
    if (!before || !isProductTable(a)) return;
    const sameSpot = before[index];
    const b =
      before.filter(isProductTable).find((s) => slug(s.title) === slug(a.title)) ??
      (sameSpot && isProductTable(sameSpot) && sameSpot.columns.length === a.columns.length ? sameSpot : null);
    if (!b || b.rows.length !== a.rows.length) return;

    const namesBefore = new Set(b.rows.map((r) => normal(productName(b, r))));
    const namesAfter = new Set(a.rows.map((r) => normal(productName(a, r))));
    a.rows.forEach((row, i) => {
      const from = rowPhotoKey(b, b.rows[i]);
      const to = rowPhotoKey(a, row);
      if (!from || !stored.has(from) || from === to || !wanted(to)) return;
      const oldName = normal(productName(b, b.rows[i]));
      const newName = normal(productName(a, row));
      if (oldName !== newName && (namesBefore.has(newName) || namesAfter.has(oldName))) return;
      moves.set(to, from);
    });
  });

  const keys = productKeys(after);
  const orphans = [...stored].filter((k) => !keys.has(k) && ![...moves.values()].includes(k));
  const homeless = [...keys].filter(wanted);
  for (const key of homeless) {
    const part = productPart(key);
    const from = orphans.filter((k) => productPart(k) === part);
    const rivals = homeless.filter((k) => productPart(k) === part);
    if (from.length === 1 && rivals.length === 1) moves.set(key, from[0]);
  }
  return moves;
}
