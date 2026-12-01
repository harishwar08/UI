import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, KnowledgeDocument } from "@/lib/database.types";
import { indexDocument } from "@/lib/rag/index-document";
import { generateDocumentSummary } from "@/lib/rag/qa-engine";

/** The most text one knowledge item may hold, however it arrives: an upload, an edit or a view. */
export const MAX_DOCUMENT_CHARS = 200_000;

/**
 * Saves a knowledge item's new title and text. Changed text gets a fresh summary
 * and is re-chunked for search, so the next call already uses it. The new
 * passages are made before anything is replaced, so a failure leaves the item
 * as it was. Null when the save fails.
 */
export async function replaceDocumentText(
  supabase: SupabaseClient<Database>,
  doc: KnowledgeDocument,
  name: string,
  text: string
): Promise<KnowledgeDocument | null> {
  const textChanged = text !== doc.raw_text;
  let oldChunks: string[] = [];
  let newChunks: string[] = [];
  if (textChanged) {
    try {
      oldChunks = await chunkIds(supabase, doc.id);
      newChunks = await indexDocument(supabase, { ...doc, name }, text);
    } catch (err) {
      console.error(`Re-indexing "${doc.name}" failed:`, err);
      return null;
    }
  }

  const summary = textChanged ? await generateDocumentSummary(text, name) : doc.summary;
  const { data: updated, error } = await supabase
    .from("knowledge_documents")
    .update({ name, raw_text: text, summary })
    .eq("id", doc.id)
    .select("*")
    .single();
  if (error || !updated) {
    await deleteChunks(supabase, newChunks);
    return null;
  }
  if (!textChanged) return updated;

  await deleteChunks(supabase, oldChunks);
  const metadata = { ...(updated.metadata || {}), chunk_count: newChunks.length };
  await supabase.from("knowledge_documents").update({ metadata }).eq("id", doc.id);
  return { ...updated, metadata };
}

// A long document has thousands of passages: the database answers at most 1,000 rows a read, and
// ids to delete go a page at a time to keep each request short.
const READ_PAGE = 1000;
const DELETE_PAGE = 100;

async function chunkIds(supabase: SupabaseClient<Database>, documentId: string): Promise<string[]> {
  const ids: string[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("knowledge_chunks")
      .select("id")
      .eq("document_id", documentId)
      .order("id")
      .range(ids.length, ids.length + READ_PAGE - 1);
    if (error) throw new Error(`Couldn't read the old passages: ${error.message}`);
    ids.push(...(data ?? []).map((c) => c.id));
    if ((data ?? []).length < READ_PAGE) return ids;
  }
}

async function deleteChunks(supabase: SupabaseClient<Database>, ids: string[]) {
  for (let at = 0; at < ids.length; at += DELETE_PAGE) {
    await supabase.from("knowledge_chunks").delete().in("id", ids.slice(at, at + DELETE_PAGE));
  }
}
