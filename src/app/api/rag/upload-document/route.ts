import { NextResponse } from "next/server";
import { canManageBusiness, loadAccessibleEmployee } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { createAdminClient } from "@/lib/supabase/admin";
import { indexDocument } from "@/lib/rag/index-document";
import { generateDocumentSummary } from "@/lib/rag/qa-engine";
import { restoreRupeeSigns } from "@/lib/rag/rupee-signs";
import { MAX_DOCUMENT_CHARS } from "@/lib/rag/update-document";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const session = await getSessionContext();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const aiEmployeeId = formData.get("aiEmployeeId");
    const customTitle = formData.get("title");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (typeof aiEmployeeId !== "string" || !aiEmployeeId) {
      return NextResponse.json({ error: "aiEmployeeId is required" }, { status: 400 });
    }

    // The uploader says 10 MB; checked here too, as a direct request skips the page.
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: `"${file.name}" is larger than 10 MB. Split it, or upload the parts that matter.` }, { status: 413 });
    }

    const supabase = createAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });
    }

    // 1. Resolve the employee, refusing ones that belong to another business
    const employee = await loadAccessibleEmployee(supabase, session, aiEmployeeId);
    if (!employee) {
      return NextResponse.json({ error: "AI Employee not found in database" }, { status: 404 });
    }

    const businessId = employee.business_id;
    // What an agent says on calls is the owner's to change, as in the Studio (studioAccess).
    if (!(await canManageBusiness(supabase, session, businessId))) {
      return NextResponse.json({ error: "Only the business owner can add documents." }, { status: 403 });
    }

    // 2. Extract text from file buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    let extractedText = "";

    const fileName = file.name.toLowerCase();
    const fileType = file.type || "application/octet-stream";

    if (fileName.endsWith(".pdf") || fileType.includes("pdf")) {
      try {
        const { extractText } = await import("unpdf");
        const { text } = await extractText(new Uint8Array(buffer));
        extractedText = Array.isArray(text) ? text.join("\n\n") : (text || "");
      } catch (pdfErr) {
        console.error("Failed to parse PDF file with unpdf:", pdfErr);
        return NextResponse.json(
          { error: `Could not extract text from PDF (${file.name}): ${(pdfErr as Error).message}. Please upload a text-readable PDF or TXT file.` },
          { status: 400 }
        );
      }
    } else {
      // txt, md, csv, json
      extractedText = buffer.toString("utf-8");
    }

    // PDF fonts that carry ₹ as a glyph extract it as "n" before amounts.
    const cleanText = restoreRupeeSigns(extractedText.replace(/\r\n/g, "\n").trim());

    if (!cleanText || cleanText.length < 5) {
      return NextResponse.json(
        { error: `Could not extract readable text from "${file.name}". The file appears empty or unreadable.` },
        { status: 400 }
      );
    }

    // The same limit as an edit: a 10 MB text file holds far more than one item should.
    if (cleanText.length > MAX_DOCUMENT_CHARS) {
      return NextResponse.json(
        {
          error: `"${file.name}" has ${cleanText.length.toLocaleString("en-IN")} characters of text; one document can hold ${MAX_DOCUMENT_CHARS.toLocaleString("en-IN")}. Split it into a few documents.`,
        },
        { status: 413 }
      );
    }

    // 3. Generate AI Summary with Groq
    const docTitle = (typeof customTitle === "string" && customTitle.trim()) || file.name;
    const aiSummary = await generateDocumentSummary(cleanText, docTitle);

    // 4. Insert into Supabase knowledge_documents. It says "processing" until its passages are
    // saved, and is taken back out if they can't be.
    const { data: doc, error: docError } = await supabase
      .from("knowledge_documents")
      .insert({
        business_id: businessId,
        ai_employee_id: aiEmployeeId,
        name: docTitle,
        source_type: "document_upload",
        file_type: file.type || "text/plain",
        raw_text: cleanText,
        summary: aiSummary,
        status: "processing",
        metadata: {
          original_filename: file.name,
          file_size_bytes: file.size,
          uploaded_by: session.profile.full_name || session.email,
          uploaded_at: new Date().toISOString(),
        },
      })
      .select("*")
      .single();

    if (docError || !doc) {
      console.error("Supabase knowledge_documents insert error:", docError);
      return NextResponse.json(
        { error: `Database insertion error: ${docError?.message || "Unknown error"}` },
        { status: 500 }
      );
    }

    // 5. Chunk, embed and store in knowledge_chunks
    let chunkIds: string[];
    try {
      chunkIds = await indexDocument(supabase, doc, cleanText, { fileName: file.name });
    } catch (err) {
      // A document without its search passages would be listed but never found; take it back out.
      await supabase.from("knowledge_documents").delete().eq("id", doc.id);
      console.error(`Indexing "${doc.name}" failed:`, err);
      return NextResponse.json({ error: `Couldn't add "${file.name}" just now. Try uploading it again.` }, { status: 503 });
    }

    // Its passages are saved: the document is searchable, with its chunk count for the dashboard.
    await supabase
      .from("knowledge_documents")
      .update({
        status: "indexed",
        metadata: {
          ...(doc.metadata || {}),
          chunk_count: chunkIds.length,
        },
      })
      .eq("id", doc.id);

    console.log(`Document "${doc.name}" processed: ${chunkIds.length} chunks stored.`);
    await syncBusinessAgents(supabase, businessId);

    return NextResponse.json({
      success: true,
      documentId: doc.id,
      name: doc.name,
      chunksCount: chunkIds.length,
      fileSize: file.size,
      message: `Document "${file.name}" indexed successfully with ${chunkIds.length} vector chunks!`,
    });
  } catch (err) {
    console.error("Document upload error:", err);
    return NextResponse.json({ error: (err as Error).message || "Failed to process document" }, { status: 500 });
  }
}
