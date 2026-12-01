import { Embeddings } from "@langchain/core/embeddings";
import type { FeatureExtractionPipelineType } from "@xenova/transformers";

/**
 * HuggingFace Sentence-Transformers Embeddings (all-MiniLM-L6-v2)
 * Compatible with LangChain Embeddings interface:
 *   from langchain_community.embeddings import HuggingFaceEmbeddings
 * 
 * Generates 384-dimensional dense vectors.
 */

// Singleton pipeline cache to avoid reloading ONNX model on every request
let pipelineInstance: FeatureExtractionPipelineType | null = null;

async function getLocalExtractor(): Promise<FeatureExtractionPipelineType> {
  if (!pipelineInstance) {
    const { pipeline } = await import("@xenova/transformers");
    pipelineInstance = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return pipelineInstance;
}

/**
 * How long the Hugging Face API may take. Indexing can wait for a cold model to load; a caller's
 * question can't, so it doesn't ask Hugging Face to wait, and search answers by keyword instead.
 */
const HF_INDEXING = { timeoutMs: 30_000, waitForModel: true };
const HF_QUESTION = { timeoutMs: 2_000, waitForModel: false };

export class HuggingFaceSentenceEmbeddings extends Embeddings {
  modelName: string;
  apiKey?: string;

  constructor(fields?: { modelName?: string; apiKey?: string; maxConcurrency?: number; maxRetries?: number }) {
    super(fields || {});
    this.modelName = fields?.modelName || "sentence-transformers/all-MiniLM-L6-v2";
    this.apiKey = fields?.apiKey || process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN;
  }

  /**
   * Embed a single query string for retrieval
   */
  async embedQuery(text: string): Promise<number[]> {
    const vectors = await this.embed([text], HF_QUESTION);
    if (!vectors[0]) throw new Error("The question couldn't be embedded.");
    return vectors[0];
  }

  /**
   * Embed multiple document chunks
   */
  async embedDocuments(texts: string[]): Promise<number[][]> {
    return this.embed(texts, HF_INDEXING);
  }

  private async embed(texts: string[], hf: { timeoutMs: number; waitForModel: boolean }): Promise<number[][]> {
    if (!texts || texts.length === 0) return [];

    // 1. Try Hugging Face Inference API if API key is provided
    if (this.apiKey && this.apiKey.trim()) {
      try {
        const hfVectors = await this.embedWithHfApi(texts, hf);
        if (hfVectors && hfVectors.length === texts.length) {
          return hfVectors;
        }
      } catch {
        // Fall back seamlessly to local pipeline without spamming server logs
      }
    }

    // 2. Local Xenova/transformers pipeline
    try {
      const extractor = await getLocalExtractor();
      const results: number[][] = [];

      for (const text of texts) {
        const clean = text.replace(/\n+/g, " ").trim();
        const output = await extractor(clean, {
          pooling: "mean",
          normalize: true,
        });

        const vector = Array.from(output.data as Float32Array);
        results.push(vector as number[]);
      }

      return results;
    } catch (err) {
      // No stand-in vector: one made from the letters finds the wrong passages without anyone
      // noticing. The caller fails, and the upload or question can be tried again.
      throw new Error(`Couldn't embed the text: ${(err as Error).message}`);
    }
  }

  private async embedWithHfApi(texts: string[], hf: { timeoutMs: number; waitForModel: boolean }): Promise<number[][]> {
    // The bare model URL runs this model's default task, sentence similarity, and rejects a
    // list of texts; the feature-extraction pipeline returns the 384-dim vectors.
    const endpoint = `https://router.huggingface.co/hf-inference/models/${this.modelName}/pipeline/feature-extraction`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: texts.map((t) => t.replace(/\n+/g, " ").trim()),
        options: { wait_for_model: hf.waitForModel },
      }),
      signal: AbortSignal.timeout(hf.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`HuggingFace API error: ${response.status}`);
    }

    const data = await response.json();
    if (Array.isArray(data)) {
      return data;
    }
    throw new Error("Invalid response format from HuggingFace API");
  }
}

export const defaultEmbeddings = new HuggingFaceSentenceEmbeddings();
