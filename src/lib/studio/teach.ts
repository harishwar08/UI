/**
 * Teaching an agent: the owner's notes, typed or spoken, or a photo such as a price list, become
 * separate facts and rules for the owner to check. Gemini reads the photo and writes each item as
 * a standalone sentence, and says which saved items each one repeats or contradicts. Nothing is
 * saved here: the owner reviews the list first, and training.ts saves it.
 */

import type { AiResult } from "@/lib/studio/ai";
import { askJson, studioGemini, type ContentPart, type StudioModel } from "@/lib/studio/model";
import { TEACH_PROMPT } from "@/lib/studio/prompts/teach";
import { TRAINING_LIMITS, cleanCategory, cleanContent, type TrainingEntry, type TrainingProposal } from "@/lib/studio/training-list";

const ITEM = {
  type: "object",
  required: ["kind", "category", "text", "same_as", "conflicts_with"],
  properties: {
    kind: { type: "string", enum: ["fact", "rule"] },
    category: { type: "string" },
    text: { type: "string" },
    same_as: { type: "integer" },
    conflicts_with: { type: "integer" },
  },
};

const TEACH = { type: "object", required: ["items"], properties: { items: { type: "array", items: ITEM } } };

// A phone photo the browser has shrunk to about 1,600 pixels comes to well under this.
export const MAX_IMAGE_CHARS = 4_000_000;
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export type TeachInput = {
  text: string;
  // A data URL: "data:image/jpeg;base64,...".
  image: string | null;
};

/** The owner's request read from a body, or what's wrong with it. */
export function readTeachInput(body: unknown): TeachInput | { error: string } {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const text = typeof b.text === "string" ? b.text.trim().slice(0, TRAINING_LIMITS.teachText) : "";
  const image = typeof b.image === "string" && b.image ? b.image : null;
  if (image && image.length > MAX_IMAGE_CHARS) return { error: "That photo is too large. Try a smaller one." };
  if (image && !IMAGE.test(image)) return { error: "Send the photo as a JPEG, PNG or WebP image." };
  if (!text && !image) return { error: "Type, say or photograph what the agent should know." };
  return { text, image };
}

function known(existing: TrainingEntry[]): string {
  if (!existing.length) return "The agent hasn't been taught anything yet.";
  const lines = existing.map((e, i) => `${i + 1}. [${e.kind}] ${e.content}`);
  return `What the agent already knows, numbered:\n${lines.join("\n")}`;
}

/** The saved item a 1-based number from the model points at, or null. */
function pick(existing: TrainingEntry[], n: unknown): string | null {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= existing.length ? existing[n - 1].id : null;
}

/** The model's items made safe to show: one sentence each, a known kind, a short category, no repeats. */
export function readProposals(answer: Record<string, unknown>, existing: TrainingEntry[]): TrainingProposal[] {
  const items = Array.isArray(answer.items) ? answer.items : [];
  const seen = new Set<string>();
  const proposals: TrainingProposal[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const text = cleanContent(item.text);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    proposals.push({
      kind: item.kind === "rule" ? "rule" : "fact",
      category: cleanCategory(item.category),
      text,
      isCore: false,
      sameAs: pick(existing, item.same_as),
      conflictsWith: pick(existing, item.conflicts_with),
    });
    if (proposals.length === TRAINING_LIMITS.proposals) break;
  }
  return proposals;
}

/**
 * Facts and rules from what the owner taught. `existing` is what the agent knows now (its own
 * items and the business's shared ones), so repeats and contradictions can be pointed out.
 */
export async function teach(input: {
  teach: TeachInput;
  existing: TrainingEntry[];
  business: { name: string; industry: string | null };
  agentName: string;
  model?: StudioModel | null;
}): Promise<AiResult<TrainingProposal[]>> {
  const model = input.model === undefined ? studioGemini(TEACH, 0.2) : input.model;
  if (!model) return { ok: false, error: "AI isn't set up on this platform yet." };

  const about = `Business: ${input.business.name}${input.business.industry ? ` (${input.business.industry})` : ""}. Agent: ${input.agentName}.`;
  const taught = [
    input.teach.text ? `What the owner is teaching now:\n${input.teach.text}` : null,
    input.teach.image ? (input.teach.text ? "The photo they sent is attached." : "The owner sent the attached photo to teach from.") : null,
  ]
    .filter(Boolean)
    .join("\n\n");
  const parts: ContentPart[] = [{ type: "text", text: `${about}\n\n${known(input.existing)}\n\n${taught}` }];
  if (input.teach.image) parts.push({ type: "image_url", image_url: input.teach.image });

  const answer = await askJson(model, [["system", TEACH_PROMPT], ["human", parts]], "teach");
  if (!answer) return { ok: false, error: "The AI couldn't read that just now. Try again." };
  const proposals = readProposals(answer, input.existing);
  if (!proposals.length) {
    return { ok: false, error: input.teach.image ? "Nothing to teach was found in that photo. Try a clearer one, or type it." : "Nothing to teach was found in that. Try saying it another way." };
  }
  return { ok: true, value: proposals, warnings: [] };
}
