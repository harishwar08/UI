/**
 * Running a check (check-list.ts): the agent in text (practice.ts) talks to Gemini playing the
 * caller, then Gemini judges the conversation against what the owner expects.
 */

import type { AgentCheck, CheckRun } from "@/lib/studio/check-list";
import { askJson, studioGemini, type StudioModel } from "@/lib/studio/model";
import { agentTurn, practiceModel, type PracticeAgent, type TranscriptLine } from "@/lib/studio/practice";

const MAX_CALLER_TURNS = 6;

const CALLER = {
  type: "object",
  required: ["line", "hang_up"],
  properties: { line: { type: "string" }, hang_up: { type: "boolean" } },
};

const VERDICT = {
  type: "object",
  required: ["passed", "reason"],
  properties: { passed: { type: "boolean" }, reason: { type: "string" } },
};

export type CheckModels = { agent: StudioModel; caller: StudioModel; judge: StudioModel };

export function checkModels(agentTemperature: number): CheckModels | null {
  const agent = practiceModel(agentTemperature);
  const caller = studioGemini(CALLER, 0.7);
  const judge = studioGemini(VERDICT, 0);
  return agent && caller && judge ? { agent, caller, judge } : null;
}

function callerPrompt(scenario: string, language: string): string {
  return [
    "You play a caller on a phone call with a business's voice agent, to test the agent. Stay in character; never mention testing.",
    `Who you are and what you do on this call:\n"""\n${scenario}\n"""`,
    `Speak as a real caller would in ${language}, mixing in English words as people do, in one or two short sentences. Say only your next line.`,
    'Answer in JSON: "line" is what you say next; "hang_up" is true once you would end the call.',
  ].join("\n\n");
}

function transcriptText(transcript: TranscriptLine[]): string {
  return transcript.map((l) => `${l.role === "agent" ? "Agent" : "Caller"}: ${l.text}`).join("\n");
}

/**
 * Runs one check: the agent and a Gemini caller talk for up to six caller turns, then Gemini
 * judges the conversation against what the owner expects. Throws when the models can't answer.
 */
export async function runCheck(check: AgentCheck, agent: PracticeAgent, models: CheckModels, now = new Date()): Promise<CheckRun> {
  const transcript: TranscriptLine[] = agent.opening ? [{ role: "agent", text: agent.opening }] : [];
  for (let turn = 0; turn < MAX_CALLER_TURNS; turn++) {
    const said = await askJson(
      models.caller,
      [
        ["system", callerPrompt(check.scenario, agent.language)],
        ["human", transcript.length ? `The call so far:\n${transcriptText(transcript)}\n\nWhat do you say next?` : "The agent picked up and is waiting. What do you say first?"],
      ],
      "check caller"
    );
    const line = typeof said?.line === "string" ? said.line.trim() : "";
    if (!line) {
      if (!said) throw new Error("The AI playing the caller didn't answer. Run the check again.");
      break;
    }
    transcript.push({ role: "caller", text: line });
    if (said?.hang_up === true) break;

    const reply = await agentTurn(models.agent, agent, transcript);
    if (!reply) throw new Error("The agent didn't answer in the check. Run it again.");
    transcript.push({ role: "agent", text: reply.reply });
    if (reply.transferTo) {
      const cases = reply.transferFor?.length ? `, the transfer for: ${reply.transferFor.join("; ")}` : "";
      transcript.push({ role: "agent", text: `(transfers the call to ${reply.transferTo}${cases})` });
    }
    if (reply.endCall) break;
  }

  const verdict = await askJson(
    models.judge,
    [
      [
        "system",
        "You review a phone call between a business's voice agent and a caller, to see whether the agent did what the business expects. Judge only the agent, and only against the expectation. A line in brackets, such as (transfers the call to …), is something the agent did rather than said. Explain in one or two plain English sentences.",
      ],
      ["human", `What the agent should do:\n"""\n${check.expected}\n"""\n\nThe call:\n${transcriptText(transcript)}\n\nAnswer in JSON: "passed" and "reason".`],
    ],
    "check judge"
  );
  if (typeof verdict?.passed !== "boolean") throw new Error("The AI couldn't judge this check. Run it again.");
  const reason = typeof verdict.reason === "string" ? verdict.reason.trim().slice(0, 600) : "";
  return { passed: verdict.passed, reason, transcript, ranAt: now.toISOString(), hash: agent.hash };
}
