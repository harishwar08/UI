"use client";

import { useEffect, useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { KnowledgeDocument } from "@/lib/database.types";

import { DocumentUploader } from "./DocumentUploader";

/**
 * An agent's documents and the uploader, on the Knowledge base page and in the Studio's
 * Agent Memory. Each document is the agent's own: other agents of the business don't use it.
 */
export function KnowledgeDocuments({ employeeId, employeeName }: { employeeId: string; employeeName: string }) {
  const confirm = useConfirm();
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  // True until the first load finishes, so "no documents" isn't shown while they are on their way.
  const [loading, setLoading] = useState(true);
  // Bumped after an upload or a delete, to read the list again.
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let stopped = false;
    fetch(`/api/rag/documents?aiEmployeeId=${employeeId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stopped || !data) return;
        setDocuments(data.documents || []);
        setTotalChunks(data.totalChunks || 0);
      })
      .catch((err) => console.error("Failed to load knowledge:", err))
      .finally(() => {
        if (!stopped) setLoading(false);
      });
    return () => {
      stopped = true;
    };
  }, [employeeId, reload]);

  async function deleteDocument(docId: string) {
    const confirmed = await confirm({
      title: "Delete this document?",
      message: "It is removed from the knowledge base, and the agent stops using it from the next call.",
      confirmLabel: "Delete document",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      const res = await fetch(`/api/rag/documents?id=${docId}`, { method: "DELETE" });
      if (res.ok) setReload((n) => n + 1);
    } catch (err) {
      console.error("Failed to delete document:", err);
    }
  }

  return (
    <DocumentUploader
      aiEmployeeId={employeeId}
      employeeName={employeeName}
      onUploadSuccess={() => setReload((n) => n + 1)}
      documents={documents}
      totalChunks={totalChunks}
      onDeleteDocument={deleteDocument}
      loading={loading}
    />
  );
}
