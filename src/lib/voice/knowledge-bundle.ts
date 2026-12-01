import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { restoreRupeeSigns } from "@/lib/rag/rupee-signs";

// How much knowledge an agent carries. It is soft: the whole 41,500-character test catalogue
// (16k tokens) added about 120 ms to the model's first words, so the limit only guards against
// a knowledge base that grows without end, and can be tuned from the environment.
export const KNOWLEDGE_CHAR_LIMIT = Number(process.env.KNOWLEDGE_CHAR_LIMIT) || 60_000;

export type KnowledgeDoc = { id: string; name: string; text: string };

export type KnowledgeItemUsage = {
  id: string;
  name: string;
  chars: number;
  // How many of its characters the agent carries, and whether that is all, part or none of it.
  sentChars: number;
  sent: "all" | "part" | "none";
};

export type KnowledgeUsage = {
  limit: number;
  // Characters the agent carries (at most the limit) and what the whole knowledge base would need.
  used: number;
  total: number;
  items: KnowledgeItemUsage[];
  // The agent looks up what was cut during the call (knowledge-tool.ts).
  lookup?: boolean;
};

/**
 * Joins the header and documents into one block, cut at the limit, and records how far
 * each document got, so the knowledge meter shows owners exactly what the agent has.
 */
export function bundleKnowledge(
  header: string[],
  docs: KnowledgeDoc[],
  limit = KNOWLEDGE_CHAR_LIMIT
): { text: string; usage: KnowledgeUsage } {
  const parts = [...header];
  let length = header.join("\n\n").length;
  const items: KnowledgeItemUsage[] = [];
  docs.forEach((doc, index) => {
    const label = `[Knowledge Item ${index + 1} - ${doc.name}]:\n`;
    const part = `${label}${doc.text}`;
    const start = parts.length ? length + 2 : 0;
    length = start + part.length;
    parts.push(part);
    const sentChars = Math.max(0, Math.min(doc.text.length, limit - start - label.length));
    items.push({
      id: doc.id,
      name: doc.name,
      chars: doc.text.length,
      sentChars,
      sent: sentChars === doc.text.length ? "all" : sentChars > 0 ? "part" : "none",
    });
  });
  const full = parts.join("\n\n");
  return {
    text: full.slice(0, limit),
    usage: { limit, used: Math.min(full.length, limit), total: full.length, items },
  };
}

/**
 * The agent's own knowledge documents as it gets them: each document belongs to the agent it
 * was uploaded for, not to every agent of the business. Oldest first, so which item a full
 * knowledge base cuts off is predictable: the newest.
 */
export async function loadKnowledgeDocs(supabase: SupabaseClient<Database>, employee: { id: string }): Promise<KnowledgeDoc[]> {
  const { data, error } = await supabase
    .from("knowledge_documents")
    .select("id, name, raw_text")
    .eq("ai_employee_id", employee.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not read the knowledge base: ${error.message}`);
  return (data ?? [])
    .map((doc) => ({
      id: doc.id,
      name: doc.name,
      // Seeded rupee amounts lost their symbol upstream and read as "n1,200" to the agent.
      text: doc.raw_text ? restoreRupeeSigns(doc.raw_text).trim() : "",
    }))
    .filter((doc) => doc.text);
}
