import { NextResponse } from "next/server";
import { canAccessBusiness, canManageBusiness, getAccessScope, loadAccessibleEmployee } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import type { KnowledgeDocument } from "@/lib/database.types";
import { removeDocumentPhotos } from "@/lib/rag/photo-store";
import { MAX_DOCUMENT_CHARS, replaceDocumentText } from "@/lib/rag/update-document";
import { createAdminClient } from "@/lib/supabase/admin";

// What an agent says on calls is the owner's to change, as in the Studio (studioAccess); other
// members of the business still see the documents.
const ownersOnly = () => NextResponse.json({ error: "Only the business owner can change the knowledge base." }, { status: 403 });

export async function GET(request: Request) {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const aiEmployeeId = searchParams.get("aiEmployeeId");

    if (!aiEmployeeId) {
      return NextResponse.json({ error: "aiEmployeeId is required" }, { status: 400 });
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });
    }

    const employee = await loadAccessibleEmployee(supabase, session, aiEmployeeId);
    if (!employee) {
      return NextResponse.json({ error: "AI Employee not found" }, { status: 404 });
    }

    // Fetch the agent's own documents from Supabase: each belongs to the agent it was uploaded for.
    let documents: Array<KnowledgeDocument & { chunk_count: number }> = [];
    let chunksCount = 0;

    try {
      const { data: dbDocs } = await supabase
        .from("knowledge_documents")
        .select("*")
        .eq("ai_employee_id", aiEmployeeId)
        .order("created_at", { ascending: false });
      const docs = dbDocs ?? [];

      // Count chunks per document directly from knowledge_chunks table
      const { data: chunkList } = await supabase
        .from("knowledge_chunks")
        .select("document_id")
        .in("document_id", docs.map((d) => d.id));

      const countMap: Record<string, number> = {};
      if (chunkList) {
        for (const c of chunkList) {
          if (c.document_id) {
            countMap[c.document_id] = (countMap[c.document_id] || 0) + 1;
          }
        }
      }

      documents = docs.map((d) => ({
        ...d,
        chunk_count: countMap[d.id] ?? d.metadata?.chunk_count ?? 1,
      }));

      const { count } = await supabase
        .from("knowledge_chunks")
        .select("id", { count: "exact", head: true })
        .eq("ai_employee_id", aiEmployeeId);
      if (count !== null) chunksCount = count;
    } catch {
      // Supabase tables pending migration
    }

    return NextResponse.json({
      documents,
      totalChunks: chunksCount,
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message || "Failed to fetch documents" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const documentId = searchParams.get("id");

    if (!documentId) {
      return NextResponse.json({ error: "Document id is required" }, { status: 400 });
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });
    }

    const scope = await getAccessScope(supabase, session);
    const { data: doc } = await supabase
      .from("knowledge_documents")
      .select("business_id")
      .eq("id", documentId)
      .maybeSingle();

    if (!doc || !canAccessBusiness(scope, doc.business_id)) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    if (!(await canManageBusiness(supabase, session, doc.business_id))) return ownersOnly();

    await supabase.from("knowledge_chunks").delete().eq("document_id", documentId);
    await supabase.from("knowledge_documents").delete().eq("id", documentId);
    await removeDocumentPhotos(supabase, { id: documentId, business_id: doc.business_id });
    await syncBusinessAgents(supabase, doc.business_id);

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message || "Failed to delete document" }, { status: 500 });
  }
}

/**
 * Owners correct a knowledge item in place: new text is re-chunked for search,
 * and the next call already carries the change.
 */
export async function PATCH(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const text = typeof body?.text === "string" ? body.text.replace(/\r\n/g, "\n").trim() : "";
  if (!name || !text) return NextResponse.json({ error: "Give the item a title and some text." }, { status: 400 });
  if (text.length > MAX_DOCUMENT_CHARS) {
    return NextResponse.json({ error: "That is too long for one item. Split it into a few." }, { status: 400 });
  }

  const { data: doc } = await supabase
    .from("knowledge_documents")
    .select("*")
    .eq("id", String(body?.id ?? ""))
    .maybeSingle();
  const scope = await getAccessScope(supabase, session);
  if (!doc || !canAccessBusiness(scope, doc.business_id)) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }
  if (!(await canManageBusiness(supabase, session, doc.business_id))) return ownersOnly();

  const updated = await replaceDocumentText(supabase, doc, name, text);
  if (!updated) return NextResponse.json({ error: "Could not save the change." }, { status: 500 });
  await syncBusinessAgents(supabase, doc.business_id);
  return NextResponse.json({ document: updated });
}
