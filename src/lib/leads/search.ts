/**
 * A PostgREST `or` filter for leads whose name, email or phone holds the query, or null when
 * nothing searchable is left. Phones match on their last ten digits, so "098765 43210" finds
 * +919876543210.
 */
export function leadSearchFilter(query: string): string | null {
  // Only letters, digits and a few signs survive, so the text can't break out of the filter.
  const text = query.replace(/[^\p{L}\p{N}@.+\-' ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const digits = query.replace(/\D/g, "").slice(-10);
  const parts: string[] = [];
  if (text.length >= 2) parts.push(`name.ilike."%${text}%"`, `email.ilike."%${text}%"`);
  if (digits.length >= 3) parts.push(`phone.ilike."%${digits}%"`);
  return parts.length ? parts.join(",") : null;
}
