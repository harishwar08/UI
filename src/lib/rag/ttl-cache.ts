/**
 * A small in-memory cache with a size bound and an expiry, for the mid-call knowledge lookup:
 * callers ask the same few questions ("price enti?", "where is the office?"), and a repeat
 * shouldn't wait on the embedding model and the database again. Each server instance keeps its
 * own; nothing here is shared or written anywhere else.
 *
 * A Map remembers insertion order, so the first key is the least recently used one: a hit is
 * moved to the end, and the first key goes when the cache is full.
 */
export class TtlCache<V> {
  private entries = new Map<string, { value: V; expires: number }>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number
  ) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expires <= Date.now()) return undefined;
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: Date.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

/** A question as the cache keys it: lower case, single spaces, without the punctuation around it. */
export function normalizeQuestion(question: string): string {
  return question
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
