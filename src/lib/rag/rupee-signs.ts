/**
 * Puts back rupee signs that text extraction lost. Some PDFs' fonts carry ₹ as a glyph that
 * comes out as a lowercase "n" ("n1,31,990"), and seeded documents lost the symbol the same way.
 * Changing every "n" before a digit also turned "N95 masks" into "₹95 masks" and model names
 * into prices, so only what reads as an amount changes: a number written with Indian or Western
 * digit grouping (n1,499, n1,31,990), or a number after a word that introduces a price
 * ("MRP n499", "Price: n250").
 */
const GROUPED = /(?<![\p{L}\p{N}])n(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?)(?![\p{L}\p{N}])/gu;
// Any case for the word ("MRP", "Price"), but only the lowercase "n" the lost sign becomes.
const AFTER_PRICE_WORD =
  /(?<![\p{L}\p{N}])((?:price|prices|mrp|cost|costs|rate|rates|fee|fees|charge|charges|amount|total|rent)\s*[:=\-–]?\s*)(n)(\d+(?:\.\d+)?)(?![\p{L}\p{N}])/giu;

export function restoreRupeeSigns(text: string): string {
  return text
    .replace(GROUPED, "₹$1")
    .replace(AFTER_PRICE_WORD, (match, lead: string, n: string, amount: string) => (n === "n" ? `${lead}₹${amount}` : match));
}
