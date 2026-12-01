import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Document, DocumentMetadata } from "./text-splitter";
import { defaultEmbeddings, HuggingFaceSentenceEmbeddings } from "./embeddings";
import {
  embedPassages,
  embedQuestion,
  multilingualEmbeddingsAvailable,
  multilingualSearchOn,
  QUESTION_BUDGET_MS,
} from "./multilingual-embeddings";
import { normalizeQuestion, TtlCache } from "./ttl-cache";

export interface SearchResult {
  id: string;
  documentId: string;
  content: string;
  metadata: DocumentMetadata;
  similarity: number;
}

export type SearchFilter = { aiEmployeeId?: string; businessId?: string; threshold?: number };

/**
 * What a search found, and whether it had to make do with the question's words alone because the
 * question couldn't be embedded in time. A degraded answer is still given, but not cached.
 */
export type SearchOutcome = { results: SearchResult[]; degraded: boolean };

type ChunkRow = {
  document_id: string;
  business_id: string;
  ai_employee_id: string;
  chunk_index: number;
  content: string;
  embedding: number[] | null;
  embedding_768?: number[];
  metadata: DocumentMetadata;
  created_at: string;
};

type Candidate = { id: string; document_id: string; content: string; metadata: DocumentMetadata | null; similarity: number };
// A passage the keyword search found: its similarity to the question when it has a vector to compare.
type KeywordCandidate = Omit<Candidate, "similarity"> & { similarity: number | null; keyword_score: number };

// Questions repeat across calls ("price enti?"), and a question's vector doesn't depend on who asks.
const questionVectors = new TtlCache<number[]>(500, 10 * 60_000);

export class SupabaseVectorStore {
  private client: SupabaseClient;
  private embeddings: HuggingFaceSentenceEmbeddings;

  constructor(client?: SupabaseClient, embeddings?: HuggingFaceSentenceEmbeddings) {
    if (client) {
      this.client = client;
    } else {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
      this.client = createClient(url, key);
    }
    this.embeddings = embeddings || defaultEmbeddings;
  }

  /**
   * Adds the passages and their vectors to knowledge_chunks and returns their ids. Throws when
   * the database doesn't take them, so the upload or edit says so and can be tried again; there
   * is no stand-in store, which would report success for passages search never finds.
   */
  async addDocuments(
    documents: Document[],
    businessId: string,
    aiEmployeeId: string,
    documentId: string
  ): Promise<string[]> {
    if (!documents || documents.length === 0) return [];

    const texts = documents.map((doc) => doc.pageContent);
    // Once search reads the multilingual vectors (phase 39), only they are made. Until then the
    // older ones are made as before, and the multilingual ones too when Cloudflare is set up, so
    // new documents need no backfill when search switches over.
    const multilingual = multilingualSearchOn();
    const embeddings = multilingual ? null : await this.embeddings.embedDocuments(texts);
    let vectors768: number[][] | null = null;
    if (multilingual || multilingualEmbeddingsAvailable()) {
      try {
        vectors768 = await embedPassages(texts);
      } catch (err) {
        // Cloudflare not set up at all won't change on a retry, so with search on these vectors
        // the upload says so. Cloudflare being down for a while shouldn't stop an upload: the
        // passages are saved with an empty vector, keyword search finds them meanwhile, and
        // `npm run knowledge:backfill` makes the vectors of every passage that has none.
        if (multilingual && !multilingualEmbeddingsAvailable()) throw err;
        const log = multilingual ? console.error : console.warn;
        log(`[Knowledge] multilingual vectors weren't made, so the passages are saved without them for the backfill: ${(err as Error).message}`);
      }
    }

    const createdAt = new Date().toISOString();
    const dbRows: ChunkRow[] = documents.map((doc, idx) => ({
      document_id: documentId,
      business_id: businessId,
      ai_employee_id: aiEmployeeId,
      chunk_index: doc.metadata?.chunkIndex ?? idx,
      content: doc.pageContent,
      embedding: embeddings ? embeddings[idx] : null,
      ...(vectors768 ? { embedding_768: vectors768[idx] } : {}),
      metadata: doc.metadata || ({} as DocumentMetadata),
      created_at: createdAt,
    }));

    const insert = (rows: ChunkRow[]) => this.client.from("knowledge_chunks").insert(rows).select("id");
    let { data, error } = await insert(dbRows);
    // An insert naming a column the database doesn't have is refused by the API (PGRST204),
    // before Postgres would say 42703.
    if ((error?.code === "PGRST204" || error?.code === "42703") && vectors768 && !multilingual) {
      // Phase 39 isn't pushed yet: keep the passages without their multilingual vectors.
      console.warn("[Knowledge] phase 39 isn't applied, so passages are saved without multilingual vectors");
      // The column must be left out, not sent empty: an array insert names every key's column.
      const withoutVectors = dbRows.map((row) => {
        const copy = { ...row };
        delete copy.embedding_768;
        return copy;
      });
      ({ data, error } = await insert(withoutVectors));
    }
    if (error) throw new Error(`The passages couldn't be saved: ${error.message}`);
    const ids = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (ids.length !== dbRows.length) throw new Error(`Only ${ids.length} of ${dbRows.length} passages were saved.`);
    console.log(`Successfully stored ${ids.length} chunks in Supabase knowledge_chunks`);
    return ids;
  }

  /** The passages closest to the question, best first. */
  async similaritySearch(query: string, k = 6, filter?: SearchFilter): Promise<SearchResult[]> {
    return (await this.search(query, k, filter)).results;
  }

  /**
   * Searches by meaning, then by the question's words. When the question can't be embedded in
   * time (QUESTION_BUDGET_MS), or the meaning search fails, it is searched by its words across all
   * of the agent's passages, ranked by how many of the rarer words each holds: that finds passages
   * saved without a vector too, which the vector searches can't see.
   */
  async search(query: string, k = 6, filter?: SearchFilter): Promise<SearchOutcome> {
    const words = questionWords(query);
    if (multilingualSearchOn()) {
      try {
        const vector = await this.questionVector("768", query, () => embedQuestion(query));
        return { results: await this.multilingualSearch(vector, words, k, filter), degraded: false };
      } catch (err) {
        console.warn(`[Knowledge] multilingual search failed, so keyword search answered: ${(err as Error).message}`);
      }
      return { results: await this.keywordSearch(words, k, filter), degraded: true };
    }

    try {
      const vector = await this.questionVector("384", query, () => withinBudget(this.embeddings.embedQuery(query), QUESTION_BUDGET_MS));
      const found = await this.olderSearch(query, vector, k, filter);
      if (found.length) return { results: found, degraded: false };
      // Nothing close enough by meaning: the question's words may still be in a passage.
      return { results: await this.keywordSearch(words, k, filter), degraded: false };
    } catch (err) {
      console.warn(`[Knowledge] the older search failed, so keyword search answered: ${(err as Error).message}`);
      return { results: await this.keywordSearch(words, k, filter), degraded: true };
    }
  }

  private async questionVector(model: string, query: string, make: () => Promise<number[]>): Promise<number[]> {
    const key = `${model}:${normalizeQuestion(query)}`;
    const cached = questionVectors.get(key);
    if (cached) return cached;
    const vector = await make();
    questionVectors.set(key, vector);
    return vector;
  }

  /**
   * The older English-only vectors (phase 3), re-ranked by the question's words with a lift for
   * prices when the question asks about them.
   */
  private async olderSearch(query: string, queryEmbedding: number[], k: number, filter?: SearchFilter): Promise<SearchResult[]> {
    const { data, error } = await this.client.rpc("match_knowledge_chunks", {
      query_embedding: queryEmbedding,
      match_threshold: filter?.threshold ?? 0.05,
      // Over-sampled, for the re-rank to choose from.
      match_count: Math.max(k * 3, 20),
      // An agent searches only its own documents, never another agent's of the same business.
      filter_employee_id: filter?.aiEmployeeId ?? null,
      filter_business_id: filter?.businessId ?? null,
    });
    if (error) throw new Error(error.message);
    const candidates = (data ?? []) as Candidate[];
    const score = hybridScorer(query);
    return candidates
      .map((chunk) => ({ chunk, score: score(chunk.content, Number(chunk.similarity.toFixed(4))) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map(({ chunk, score }) => ({
        id: chunk.id,
        documentId: chunk.document_id,
        content: chunk.content,
        metadata: chunk.metadata ?? ({} as DocumentMetadata),
        similarity: Math.min(0.99, Number(score.toFixed(4))),
      }));
  }

  /**
   * Search on the multilingual vectors (phase 39), then a light re-rank by the question's own
   * words. The keyword scoring above is English-only and outweighed the vectors, which put the
   * right passage lower for Telugu questions; here a word counts by how rare it is among the
   * candidates, so "Kondapur" or "premium" lifts a passage and "office", found in most, barely
   * does, and a Telugu question whose words aren't in English documents keeps the vectors' order.
   */
  private async multilingualSearch(vector: number[], words: string[], k: number, filter?: SearchFilter): Promise<SearchResult[]> {
    // An agent searches only its own documents, never another agent's of the same business.
    const [byMeaning, byWords] = await Promise.all([
      this.client.rpc("match_knowledge_chunks_768", {
        query_embedding: vector,
        match_threshold: filter?.threshold ?? 0.05,
        match_count: Math.max(k * 4, 24),
        filter_employee_id: filter?.aiEmployeeId ?? null,
        filter_business_id: filter?.businessId ?? null,
      }),
      // The words only add candidates; the meaning search still answers when they can't be read.
      this.keywordCandidates(words, filter, vector, 40).catch((err: Error) => {
        console.warn(`[Knowledge] keyword candidates couldn't be read: ${err.message}`);
        return [] as KeywordCandidate[];
      }),
    ]);
    if (byMeaning.error) throw new Error(byMeaning.error.message);
    const meaning = ((byMeaning.data ?? []) as Candidate[]).map((row) => ({ ...row, similarity: Number(row.similarity) || 0 }));
    const found = new Map<string, Candidate>(meaning.map((row) => [row.id, row]));
    // A passage saved while Cloudflare was down has no vector to compare: it starts level with
    // the typical meaning match, and its words decide where it ends up.
    const typical = meaning.length ? meaning.reduce((sum, row) => sum + row.similarity, 0) / meaning.length : 0;
    for (const row of byWords) {
      if (!found.has(row.id)) {
        found.set(row.id, { id: row.id, document_id: row.document_id, content: row.content, metadata: row.metadata, similarity: row.similarity ?? typical });
      }
    }
    return rerankByWords([...found.values()], words)
      .slice(0, k)
      .map(({ row }) => toResult(row, row.similarity));
  }

  /** Passages ranked by the question's words alone, for when the question has no vector. */
  private async keywordSearch(words: string[], k: number, filter?: SearchFilter): Promise<SearchResult[]> {
    const rows = await this.keywordCandidates(words, filter, null, Math.max(k * 4, 24));
    return rows
      .sort((a, b) => b.keyword_score - a.keyword_score)
      .slice(0, k)
      .map((row) => toResult(row, row.keyword_score));
  }

  /**
   * The agent's passages holding any of the question's words, best first, with each one's share of
   * the words' weight (rarer words weigh more) and, given the question's vector, its similarity.
   * One round trip (search_knowledge_chunks_keyword, phase 60) that never sends vectors back.
   */
  private async keywordCandidates(words: string[], filter: SearchFilter | undefined, vector: number[] | null, limit: number): Promise<KeywordCandidate[]> {
    const employeeId = filter?.aiEmployeeId ?? null;
    const businessId = filter?.businessId ?? null;
    if (!words.length || (!employeeId && !businessId)) return [];
    const { data, error } = await this.client.rpc("search_knowledge_chunks_keyword", {
      query_words: words,
      match_count: limit,
      filter_employee_id: employeeId,
      filter_business_id: businessId,
      query_embedding: vector,
    });
    if (!error) {
      return ((data ?? []) as KeywordCandidate[]).map((row) => ({
        ...row,
        similarity: typeof row.similarity === "number" ? row.similarity : null,
        keyword_score: Number(row.keyword_score) || 0,
      }));
    }
    if (error.code !== "PGRST202" && error.code !== "42883") throw new Error(error.message);

    // Phase 60 isn't pushed yet: one query for passages holding any of the words, ranked here.
    // The words are letters and digits only (questionWords), so they can't break the filter.
    let query = this.client
      .from("knowledge_chunks")
      .select("id, document_id, content, metadata")
      .or(words.map((word) => `content.ilike.*${word}*`).join(","));
    query = employeeId ? query.eq("ai_employee_id", employeeId) : query.eq("business_id", businessId!);
    const { data: rows, error: readError } = await query.limit(200);
    if (readError) throw new Error(readError.message);
    const found = (rows ?? []) as Array<Omit<Candidate, "similarity">>;
    const scores = wordScores(found, words);
    return found
      .map((row, i) => ({ ...row, similarity: null, keyword_score: scores[i] }))
      .sort((a, b) => b.keyword_score - a.keyword_score)
      .slice(0, limit);
  }
}

function toResult(row: Omit<Candidate, "similarity">, similarity: number): SearchResult {
  return {
    id: row.id,
    documentId: row.document_id,
    content: row.content,
    metadata: row.metadata ?? ({} as DocumentMetadata),
    similarity: Number(similarity.toFixed(4)),
  };
}

/** `task`, or a rejection once `ms` have passed, so a slow model can't hold up a call. */
function withinBudget<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the question wasn't embedded within ${ms} ms`)), ms);
  });
  return Promise.race([task, late]).finally(() => clearTimeout(timer));
}

// Words the older search's re-rank ignores.
const STOP_WORDS = new Set([
  "what", "is", "the", "are", "me", "you", "of", "in", "for", "a", "an", "on", "at", "to",
  "can", "tell", "please", "give", "about", "your", "our", "and", "do", "how", "much",
  "i", "want", "know", "show", "any", "some", "detail", "details",
]);

/** The older search's score: vector similarity and the question's words, plus prices when asked about. */
function hybridScorer(query: string): (content: string, vectorSim: number) => number {
  const lowerQuery = query.toLowerCase();
  const queryTerms = lowerQuery.split(/[\s,?.!/\\;:()]+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  const isAskingForPrice = /(price|prices|cost|costs|rate|rates|pricing|how much|fee|quote|charge|catalog|catalogue|discount|offer)/i.test(lowerQuery);

  return (content, vectorSim) => {
    const lowerContent = content.toLowerCase();
    const matchCount = queryTerms.filter((term) => lowerContent.includes(term)).length;
    const termRatio = queryTerms.length > 0 ? matchCount / queryTerms.length : 0;
    let score = vectorSim * 0.4 + termRatio * 0.4;

    // Boost if user asks about price/catalog and chunk contains actual pricing data
    if (isAskingForPrice && /(?:₹|rs\.?|inr|\bprice\b|\b\d{1,3},\d{2,3}\b)/i.test(content)) {
      score += 0.25;
    }

    // Strong boost for exact multi-character query term hits (e.g. specific product names like 'iphone', 'voltas', 'lg', 'refrigerator')
    for (const term of queryTerms) {
      if (term.length >= 3 && lowerContent.includes(term)) score += 0.15;
    }
    return score;
  };
}

// How much the question's words can add to a passage's similarity, at most.
const WORD_WEIGHT = 0.15;
// Words that say nothing about what is asked, in English and in the Telugu people type in English letters.
const QUESTION_FILLER = new Set(
  (
    "what which where when who whom whose why how much many the and are was were is be been you your yours our ours me my mine " +
    "can could will would should shall may might must do does did have has had for from with about into onto than that this these " +
    "those there here any some tell please give know want need get got show say said also just only very really like " +
    "entha enti emi emiti ela ekkada eppudu evaru enni unda untunda undha cheppandi cheyyandi chestara chestaru istara " +
    "andi garu meeru mee memu naku naaku ki lo ni nu tho kuda kani ledu leda"
  ).split(" ")
);

/**
 * The words of a question worth matching: lower case, no filler, plurals made singular. Vowel
 * signs (\p{M}) belong to the word, or a Telugu or Hindi word would fall apart at every one.
 */
function questionWords(question: string): string[] {
  const words = question
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => (/^\p{N}+$/u.test(w) ? w.length >= 2 : w.length >= 3) && !QUESTION_FILLER.has(w))
    .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return [...new Set(words)].slice(0, 8);
}

/**
 * Each passage's share of the question's words, each word weighted by how rare it is among the
 * passages, so words in nearly every passage barely count. A word no passage holds still counts
 * toward the whole, as the rarest, so a question half about something else scores lower.
 */
function wordScores(rows: Array<{ content: string }>, words: string[]): number[] {
  const texts = rows.map((row) => row.content.toLowerCase());
  const n = rows.length;
  const rarest = Math.log((n + 1) / 0.5);
  const weights = words.map((word) => {
    const holders = texts.filter((text) => text.includes(word)).length;
    return { word, weight: holders ? Math.log((n + 1) / (holders + 0.5)) : rarest, found: holders > 0 };
  });
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  return texts.map((text) => {
    const held = weights.reduce((sum, w) => (w.found && text.includes(w.word) ? sum + w.weight : sum), 0);
    return total ? held / total : 0;
  });
}

/** The candidates in order of similarity plus a lift for the question's words they hold. */
function rerankByWords(rows: Candidate[], words: string[]): Array<{ row: Candidate; score: number }> {
  const scores = wordScores(rows, words);
  return rows.map((row, i) => ({ row, score: row.similarity + WORD_WEIGHT * scores[i] })).sort((a, b) => b.score - a.score);
}
