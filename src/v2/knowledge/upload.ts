import { errorOf, send } from "../deploy/kit/send";

export type KbFile = { id: string; name: string; status: string; createdAt: string };
export type KnowledgeBase = { key: string; name: string; description: string; agentId: string; files: KbFile[]; updatedAt: string };

/** A folder's documents carry its name as a "folder/" prefix, so they come back grouped. */
export function folderTitle(folder: string, file: string): string {
  return `${folder}/${file.replace(/\.[^.]+$/, "")}`;
}

export function folderNameProblem(name: string): string | null {
  if (name.length < 3) return "Name must be at least 3 characters.";
  if (name.length > 32) return "Name must be at most 32 characters.";
  if (/[A-Z]/.test(name)) return "Use lowercase letters only.";
  if (!/^[a-z0-9_-]+$/.test(name)) return "Use lowercase letters, digits, hyphens, or underscores only.";
  return null;
}

/** Uploads each file for the agent and returns the ones that went in, and the first error. */
export async function uploadFiles(files: File[], folder: string, agentId: string): Promise<{ done: KbFile[]; error: string | null }> {
  const done: KbFile[] = [];
  let error: string | null = null;
  for (const file of files) {
    const form = new FormData();
    form.append("file", file);
    form.append("aiEmployeeId", agentId);
    form.append("title", folderTitle(folder, file.name));
    const answer = await send("/api/rag/upload-document", "POST", form);
    if (!answer.ok) {
      error ??= errorOf(answer, `Couldn't upload ${file.name}.`);
      continue;
    }
    const id = answer.data?.documentId;
    done.push({ id: typeof id === "string" ? id : `${file.name}-${Date.now()}`, name: file.name.replace(/\.[^.]+$/, ""), status: "indexed", createdAt: new Date().toISOString() });
  }
  return { done, error };
}
