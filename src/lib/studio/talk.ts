/**
 * Talk in the browser: the owner talks to the agent's test copy (preview.ts) through their
 * microphone, with the editor's unsaved edits, and hears it as a caller would. The browser connects
 * straight to Cartesia's agent WebSocket, as Cartesia's own web calls do: our server brings the test
 * copy up to date, then hands over a short-lived access token in the socket's address.
 *
 * Cartesia can't limit a token to one agent: while it lasts it could open a conversation with any
 * agent on the platform's account, given that agent's id, and ids are random and never shown to
 * other businesses. So a token lasts only as long as connecting takes, and each talk counts as one
 * of the business's daily test calls. A talk is free and never a lead or a charge.
 *
 * An agent switched to our own engine (docs/10, E8) is talked to there instead: the browser joins
 * a LiveKit room the engine's worker waits in, with a token for that room alone.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { CARTESIA_VERSION, cartesiaHeaders } from "@/lib/cartesia/client";
import type { Database } from "@/lib/database.types";
import { agentRuntime, engineHasRoom } from "@/lib/engine/switch";
import { startEngineTalk } from "@/lib/engine/test-call";
import { sampleValues, type CompileIssue, type SampleLead } from "@/lib/studio/compile";
import { markTesting } from "@/lib/studio/pause";
import { syncPreviewAgent } from "@/lib/studio/preview";
import { refusalFor, takeStudioUse } from "@/lib/studio/usage";

type AdminClient = SupabaseClient<Database>;

/** How long the browser has to open the socket with its token. */
export const TALK_TOKEN_SECONDS = 30;

export type TalkStart =
  | { ok: true; url: string }
  // On our engine: the LiveKit server and the browser's token for the talk's room.
  | { ok: true; engine: { url: string; token: string } }
  | { ok: false; error: string; status: number; errors?: CompileIssue[] };

/** The test copy's WebSocket, with the token the browser opens it with. */
export function talkUrl(agentId: string, token: string): string {
  const url = new URL(`${CARTESIA_API.replace(/^http/, "ws")}/v1/agents/websocket/${encodeURIComponent(agentId)}`);
  url.searchParams.set("cartesia_version", CARTESIA_VERSION);
  url.searchParams.set("access_token", token);
  return url.toString();
}

/** A Cartesia access token that can open agent conversations, and nothing else, for TALK_TOKEN_SECONDS. */
async function talkToken(): Promise<string> {
  const res = await fetch(`${CARTESIA_API}/access-token`, {
    method: "POST",
    headers: cartesiaHeaders(),
    body: JSON.stringify({ grants: { agent: true }, expires_in: TALK_TOKEN_SECONDS }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Cartesia API error (${res.status}): ${(await res.text().catch(() => "")).slice(0, 300)}`);
  const body = (await res.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof body?.token !== "string" || !body.token) throw new Error("Cartesia sent no token");
  return body.token;
}

/** Brings the test copy up to date with `draft` and returns the address the browser talks to it on. */
export async function startTalk(
  supabase: AdminClient,
  owner: { userId: string | null; businessId: string },
  employeeId: string,
  draft: unknown,
  lead?: SampleLead
): Promise<TalkStart> {
  const { businessId } = owner;
  const { data: business } = await supabase.from("businesses").select("name, industry").eq("id", businessId).maybeSingle();
  if (!business) return { ok: false, error: "The business wasn't found.", status: 404 };

  const use = await takeStudioUse(supabase, businessId, "test_call");
  if (use !== "ok") return { ok: false, ...refusalFor("test_call", use) };

  // On the engine the sample lead rides with the job, as a call's details do.
  if ((await agentRuntime(supabase, employeeId)) === "engine" && (await engineHasRoom(supabase))) {
    const engine = await startEngineTalk(supabase, owner, employeeId, draft, sampleValues(business, lead));
    if (engine && !engine.ok) return engine;
    if (engine) {
      await markTesting(supabase, employeeId);
      return { ok: true, engine: { url: engine.url, token: engine.token } };
    }
  }

  // A browser's token can't send the call's variables, so the owner's sample lead goes into the copy itself.
  const preview = await syncPreviewAgent(supabase, employeeId, draft, undefined, sampleValues(business, lead));
  if ("error" in preview) return { ok: false, error: preview.error, status: preview.errors ? 400 : 502, errors: preview.errors };

  let token: string;
  try {
    token = await talkToken();
  } catch (err) {
    console.error(`[Studio] no talk token for ${employeeId}: ${(err as Error).message}`);
    return { ok: false, error: "Couldn't start the talk just now. Try again in a moment.", status: 502 };
  }
  await markTesting(supabase, employeeId);
  return { ok: true, url: talkUrl(preview.agentId, token) };
}
