/**
 * Multilingual embeddings for knowledge search that understands callers asking in Telugu or
 * Tanglish: Google's EmbeddingGemma (@cf/google/embeddinggemma-300m, 768 dimensions) on Cloudflare
 * Workers AI's free plan. Chosen on 2026-11-14 by asking 20 Telugu and Tanglish questions of a real
 * store's 60-passage document (scripts/knowledge-search-eval.ts): it put the right passage first for
 * all 20, in about 0.3 s a question from India. bge-m3 put 19 first, Qwen3-Embedding 0.6B 16 (and
 * took about 1 s). Before it, Vertex AI's gemini-embedding-001 put 18 first; it was dropped when that
 * Google Cloud project's billing and key went (2026-11-14).
 *
 * The free plan can't bill: past its daily allowance, Cloudflare refuses requests, and search falls
 * back to the older one. Vectors from different models can't be compared, so a new model needs every
 * passage made again: `npm run knowledge:backfill -- --all`.
 *
 * A failed request is retried and then reported; there is no stand-in vector, because a made-up
 * vector finds the wrong passages without anyone noticing. Passages saved while Cloudflare was down
 * keep an empty vector, found by keyword until `npm run knowledge:backfill` fills it.
 */

export const MULTILINGUAL_MODEL = "@cf/google/embeddinggemma-300m";
export const MULTILINGUAL_DIMENSIONS = 768;

// EmbeddingGemma's own prompts for search: the question and the passages are worded differently.
const PROMPT = {
  question: "task: search result | query: ",
  passage: "title: none | text: ",
};

// Passages go a batch a request, a few requests at once.
const BATCH = 20;
const PARALLEL = 3;

/**
 * How hard one request tries. Indexing has time to spare: an upload waits a few seconds rather
 * than fail on a busy model. A caller's question doesn't: the engine gives up on the lookup after
 * 8 s and Cartesia's tool after 10 s, so the question gets one retry inside a total budget, and
 * search answers by keyword when the vector isn't back in time.
 */
type RetryPolicy = { attempts: number; timeoutMs: number; backoffMs: number; budgetMs: number };
const INDEXING: RetryPolicy = { attempts: 4, timeoutMs: 15_000, backoffMs: 500, budgetMs: 60_000 };
export const QUESTION_BUDGET_MS = 2_500;
const QUESTION: RetryPolicy = { attempts: 2, timeoutMs: 1_800, backoffMs: 100, budgetMs: QUESTION_BUDGET_MS };

/**
 * Whether knowledge search reads the multilingual vectors (phase 39). Off, search uses the older
 * English-only vectors.
 */
export function multilingualSearchOn(): boolean {
  return process.env.KNOWLEDGE_SEARCH_MULTILINGUAL?.trim() === "1";
}

function connection(): { url: string; token: string } | null {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_AI_TOKEN?.trim();
  if (!account || !token) return null;
  return { url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MULTILINGUAL_MODEL}`, token };
}

/** Whether Cloudflare Workers AI is set up, so multilingual vectors can be made. */
export function multilingualEmbeddingsAvailable(): boolean {
  return connection() !== null;
}

function retryable(status: number): boolean {
  return status === 429 || status >= 500;
}

async function embedBatch(texts: string[], prompt: string, policy: RetryPolicy): Promise<number[][]> {
  const cloudflare = connection();
  if (!cloudflare) throw new Error("Cloudflare Workers AI isn't set up (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN), so knowledge can't be searched.");
  const body = JSON.stringify({ text: texts.map((text) => prompt + text.replace(/\s+/g, " ").trim()) });
  const deadline = Date.now() + policy.budgetMs;
  let last = "";
  for (let attempt = 1; attempt <= policy.attempts; attempt++) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    let status = 0;
    try {
      const res = await fetch(cloudflare.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${cloudflare.token}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(Math.min(policy.timeoutMs, left)),
      });
      status = res.status;
      if (res.ok) {
        const data = (await res.json())?.result?.data;
        if (Array.isArray(data) && data.length === texts.length && data.every((v) => Array.isArray(v) && v.length === MULTILINGUAL_DIMENSIONS)) {
          return data as number[][];
        }
        throw new Error("Cloudflare Workers AI answered without the embeddings.");
      }
      last = `Cloudflare Workers AI embeddings error (${res.status}): ${(await res.text()).slice(0, 200)}`;
    } catch (err) {
      last = (err as Error).message;
    }
    // A refused token or a bad request won't change on a retry; a network error or a busy model may.
    if (status && !retryable(status) && status !== 200) break;
    const pause = policy.backoffMs * 3 ** (attempt - 1);
    if (attempt < policy.attempts && Date.now() + pause < deadline) await new Promise((resolve) => setTimeout(resolve, pause));
  }
  throw new Error(last || "Cloudflare Workers AI didn't answer in time.");
}

/** One vector a passage, in order; throws when any can't be made, after a few patient retries. */
export async function embedPassages(texts: string[]): Promise<number[][]> {
  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) batches.push(texts.slice(i, i + BATCH));
  const vectors: number[][][] = new Array(batches.length);
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const i = next++;
      vectors[i] = await embedBatch(batches[i], PROMPT.passage, INDEXING);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, batches.length) }, worker));
  return vectors.flat();
}

/** The vector a caller's question is searched with, within QUESTION_BUDGET_MS or not at all. */
export async function embedQuestion(text: string): Promise<number[]> {
  const [vector] = await embedBatch([text], PROMPT.question, QUESTION);
  return vector;
}
