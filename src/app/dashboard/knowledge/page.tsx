import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { KnowledgeView } from "@/v2/knowledge/KnowledgeView";
import type { KnowledgeBase } from "@/v2/knowledge/upload";

type DocRow = { id: string; name: string; ai_employee_id: string; status: string; created_at: string; updated_at: string };

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "agent";
}

/**
 * Knowledge base: the business's uploaded documents as folders. A document named "folder/file"
 * belongs to that folder; older ones without a folder sit in their agent's own.
 */
export default async function KnowledgePage() {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();
  const agents = workspace.aiEmployees.map((a) => ({ id: a.id, name: a.name }));

  let bases: KnowledgeBase[] = [];
  let canManage = false;
  if (business && admin) {
    const [manage, docs] = await Promise.all([
      canManageBusiness(admin, session, business.id),
      admin.from("knowledge_documents").select("id, name, ai_employee_id, status, created_at, updated_at").eq("business_id", business.id).order("created_at", { ascending: false }),
    ]);
    canManage = manage;
    const folders = new Map<string, KnowledgeBase>();
    for (const doc of (docs.data ?? []) as DocRow[]) {
      const cut = doc.name.indexOf("/");
      const agentName = agents.find((a) => a.id === doc.ai_employee_id)?.name ?? "agent";
      const folder = cut > 0 ? doc.name.slice(0, cut) : `${slug(agentName)}-knowledge`;
      const key = `${doc.ai_employee_id}:${folder}`;
      const kb = folders.get(key) ?? { key, name: folder, description: `Documents ${agentName} answers callers from`, agentId: doc.ai_employee_id, files: [], updatedAt: doc.updated_at };
      kb.files.push({ id: doc.id, name: cut > 0 ? doc.name.slice(cut + 1) : doc.name, status: doc.status, createdAt: doc.created_at });
      if (doc.updated_at > kb.updatedAt) kb.updatedAt = doc.updated_at;
      folders.set(key, kb);
    }
    bases = [...folders.values()];
  }

  return <KnowledgeView bases={bases} agents={agents} canManage={canManage} uploader={session.email} />;
}
