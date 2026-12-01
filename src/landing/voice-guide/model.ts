import { ChatVertexAI } from "@langchain/google-vertexai";
import { ChatGroq } from "@langchain/groq";

import { vertexServiceAccount, type AnalysisModel } from "@/lib/voice/vertex";

/**
 * The guide's replies are spoken, so every moment before the first word is a pause the visitor
 * hears. Measured from Hyderabad on 2026-10-16 with the guide's prompt: Groq gave its first words
 * in 0.18–0.36 s, Gemini 2.5 Flash (thinking off, Mumbai region) in 0.6–1.1 s and Gemini 3.5
 * Flash-Lite in 0.7–1.15 s. Groq goes first; Gemini answers when Groq refuses, e.g. at its
 * free tier's per-minute limit.
 */
export function getGuideModel(): AnalysisModel | null {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const groq = groqKey
    ? new ChatGroq({
        apiKey: groqKey,
        model: process.env.GUIDE_GROQ_MODEL?.trim() || process.env.GROQ_MODEL?.trim() || "qwen/qwen3.8-27b",
        temperature: 0.5,
        maxTokens: 300,
        // A refusal goes straight to Gemini; retrying with backoff would leave the visitor waiting.
        maxRetries: 0,
      })
    : null;
  const account = vertexServiceAccount();
  const gemini = account
    ? new ChatVertexAI({
        model: process.env.GUIDE_MODEL?.trim() || "gemini-2.5-flash",
        location: process.env.GUIDE_MODEL_LOCATION?.trim() || "asia-south1",
        temperature: 0.5,
        maxOutputTokens: 300,
        thinkingBudget: 0,
        maxRetries: 1,
        authOptions: {
          credentials: { client_email: account.client_email, private_key: account.private_key },
          projectId: account.project_id,
        },
      })
    : null;

  if (groq && gemini) return groq.withFallbacks([gemini]);
  return groq ?? gemini;
}
