import { KNOWLEDGE_TOOL_NAME, documentsCut } from "@/lib/cartesia/knowledge-tool";
import { bundleKnowledge, type KnowledgeDoc, type KnowledgeUsage } from "@/lib/voice/knowledge-bundle";

/**
 * Starts the part of a Cartesia agent's instructions the platform writes. Everything above
 * it is the owner's script and is never changed; everything from it down is replaced on
 * every sync, so it says so to whoever opens the agent in Cartesia's Playground.
 */
export const KNOWLEDGE_MARKER =
  "### Business knowledge (synced from the AI Employee platform. Everything from this line down is replaced whenever the knowledge base changes: edit the documents on the platform, not here.)";

// Put between the owner's script and the marker by the first sync, and taken away with the section.
const SEPARATOR = "\n\n";
const SYNCED_PREFIX = "Last synced: ";
const GUIDANCE =
  "Answer questions about products, prices, offers and policies from this knowledge. If the answer is not here, say you will check and have the team call back. Never guess a price.";
// Added when the documents don't all fit and the agent has the lookup tool for the rest.
// Without the second sentence, an agent answered "where is your office?" from a passage that only
// said an adviser could visit, instead of looking the address up (engine test, 2026-10-26).
const LOOKUP_GUIDANCE = `Not all of the business's documents fit here. When a caller asks something this knowledge doesn't answer, look it up with the ${KNOWLEDGE_TOOL_NAME} tool before saying you will check. When they ask for a specific detail, such as an address, timings, a price, a fee or a rate, and this knowledge doesn't state it exactly, look it up rather than answering from something only loosely related, unless your own instructions already say how to answer it.`;

export type KnowledgeSection = { text: string; usage: KnowledgeUsage };

/**
 * The section an agent should carry for these documents and any extra briefing (such as what
 * it can send on WhatsApp), or null when there is neither. Documents past the limit are cut;
 * with `lookupTool` (the platform has the business_knowledge tool) the agent is told to look
 * the rest up, and `usage.lookup` says so. `capture`, what to find out on the call, comes after
 * the documents and outside the limit, so a long price list never pushes it out.
 */
export function buildKnowledgeSection(
  docs: KnowledgeDoc[],
  syncedAt: Date,
  limit?: number,
  briefing = "",
  lookupTool = false,
  capture = ""
): KnowledgeSection | null {
  if (!docs.length && !briefing && !capture) return null;
  // Answering from the knowledge only means something when there is some; a section that only
  // says what to find out has none.
  const guidance = docs.length || briefing ? [GUIDANCE] : [];
  const header = (lookup: boolean) => [...guidance, ...(lookup ? [LOOKUP_GUIDANCE] : []), ...(briefing ? [briefing] : [])];
  let bundle = bundleKnowledge(header(false), docs, limit);
  if (lookupTool && documentsCut(bundle.usage)) {
    bundle = bundleKnowledge(header(true), docs, limit);
    bundle.usage.lookup = true;
  }
  const body = [bundle.text, capture].filter(Boolean).join("\n\n");
  return { text: `${KNOWLEDGE_MARKER}\n${SYNCED_PREFIX}${syncedAt.toISOString()}\n\n${body}`, usage: bundle.usage };
}

/** The platform's section of an agent's instructions, or null when it has none. */
export function knowledgeSectionOf(instructions: string): string | null {
  const at = instructions.indexOf(KNOWLEDGE_MARKER);
  return at < 0 ? null : instructions.slice(at);
}

/** When a section was synced, and its knowledge without that line, so two syncs of the same documents compare equal. */
export function parseKnowledgeSection(section: string): { syncedAt: string | null; body: string } {
  const rest = section.slice(KNOWLEDGE_MARKER.length).replace(/^\n/, "");
  if (!rest.startsWith(SYNCED_PREFIX)) return { syncedAt: null, body: rest };
  const end = rest.indexOf("\n");
  const line = end < 0 ? rest : rest.slice(0, end);
  return { syncedAt: line.slice(SYNCED_PREFIX.length).trim() || null, body: end < 0 ? "" : rest.slice(end + 1) };
}

/** The section with its time line set to `syncedAt` and its knowledge exactly as it was. */
export function withSyncedAt(section: string, syncedAt: string): string {
  const parsed = parseKnowledgeSection(section);
  // The parsed body starts with the blank line that follows the time line.
  return parsed.syncedAt === null ? section : `${KNOWLEDGE_MARKER}\n${SYNCED_PREFIX}${syncedAt}\n${parsed.body}`;
}

/**
 * The agent's instructions with its knowledge section replaced by `section`, or removed when
 * null. Everything above the marker stays exactly as it is, including edits made in Cartesia.
 */
export function mergeKnowledgeSection(instructions: string, section: string | null): string {
  const at = instructions.indexOf(KNOWLEDGE_MARKER);
  if (at < 0) {
    if (!section) return instructions;
    return instructions ? `${instructions}${SEPARATOR}${section}` : section;
  }
  const script = instructions.slice(0, at);
  if (section) return script + section;
  return script.endsWith(SEPARATOR) ? script.slice(0, -SEPARATOR.length) : script;
}
