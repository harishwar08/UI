import { ChatGroq } from "@langchain/groq";
import { PromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";

/**
 * Helper to initialize ChatGroq model instance
 */
export function getChatGroq(customApiKey?: string, modelOverride?: string, maxTokens = 1500): ChatGroq | null {
  const apiKey = customApiKey || process.env.GROQ_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }

  try {
    return new ChatGroq({
      apiKey: apiKey.trim(),
      model: modelOverride || process.env.GROQ_MODEL || "qwen/qwen3.8-27b",
      temperature: 0.2,
      maxTokens,
    });
  } catch (err) {
    console.warn("Failed to initialize ChatGroq:", err);
    return null;
  }
}

/**
 * 1. AI Summary Generation
 * Summarizes business documents, price lists, or voice transcripts using Groq LLM
 */
export async function generateDocumentSummary(text: string, docName?: string): Promise<string> {
  const llm = getChatGroq();
  if (!llm) {
    // Fallback if GROQ_API_KEY not yet configured in .env
    const cleaned = text.replace(/\s+/g, " ").trim();
    return cleaned.slice(0, 200) + (cleaned.length > 200 ? "..." : "");
  }

  try {
    const summaryPrompt = PromptTemplate.fromTemplate(`
You are an expert business knowledge analyst. Summarize the following business document in 2-3 concise, informative sentences.
Highlight the primary products, services, prices, offers, or operating policies covered.

Document Name: {docName}
Content:
"""
{text}
"""

Summary:
`);

    let response = "";
    try {
      const chain = summaryPrompt.pipe(llm).pipe(new StringOutputParser());
      response = await chain.invoke({
        docName: docName || "Business Document",
        text: text.slice(0, 4000), // First 4k chars for summary
      });
    } catch (primaryErr) {
      const fallbackLlm = getChatGroq(undefined, "openai/gpt-oss-20b");
      if (fallbackLlm) {
        const fallbackChain = summaryPrompt.pipe(fallbackLlm).pipe(new StringOutputParser());
        response = await fallbackChain.invoke({
          docName: docName || "Business Document",
          text: text.slice(0, 4000),
        });
      } else {
        throw primaryErr;
      }
    }

    return response.trim();
  } catch (err) {
    console.warn("Groq summary generation failed, using excerpt:", (err as Error)?.message);
    const cleaned = text.replace(/\s+/g, " ").trim();
    return cleaned.slice(0, 200) + (cleaned.length > 200 ? "..." : "");
  }
}
