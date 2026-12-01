/**
 * Each of a business's own numbers gets a LiveKit outbound trunk of its own: its phone company's
 * SIP address and login, calling from that number. The engine dials a call through the trunk of
 * the number it picked (lines.ts), as voice-agent/setup_trunk.py's one trunk does for the
 * platform number. Once the number is live it also gets an inbound trunk and dispatch rule, so a
 * call to it rings an agent on our engine, as voice-agent/setup_inbound.py sets up by hand.
 */

import { RoomAgentDispatch, RoomConfiguration, SipClient, type CreateSipOutboundTrunkOptions } from "livekit-server-sdk";

import type { PhoneNumber } from "@/lib/database.types";
import { engineAgentName } from "@/lib/engine/dispatch";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

// livekit.SIPTransport, which the SDK doesn't export.
const TRANSPORTS: Record<PhoneNumber["sip_transport"], CreateSipOutboundTrunkOptions["transport"]> = {
  auto: 0 as CreateSipOutboundTrunkOptions["transport"],
  udp: 1 as CreateSipOutboundTrunkOptions["transport"],
  tcp: 2 as CreateSipOutboundTrunkOptions["transport"],
};

function sipClient(): SipClient | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  return url && key && secret ? new SipClient(url, key, secret) : null;
}

/** The trunk's name in LiveKit's dashboard: the number and its row, so a stray one can be traced. */
function trunkName(row: Pick<PhoneNumber, "id" | "number">): string {
  return `Own ${row.number} (${row.id.slice(0, 8)})`;
}

/** Makes the number's trunk, replacing the one it had (after a change of login, say). */
export async function saveNumberTrunk(
  row: Pick<PhoneNumber, "id" | "business_id" | "number" | "sip_address" | "sip_username" | "sip_password" | "sip_transport" | "livekit_trunk_id">
): Promise<{ ok: true; trunkId: string } | { ok: false; error: string }> {
  const sip = sipClient();
  if (!sip) return { ok: false, error: "Our voice engine isn't set up on this server yet." };
  let password: string | undefined;
  try {
    password = row.sip_password ? decryptSecret(row.sip_password) : undefined;
  } catch {
    return { ok: false, error: "The saved password can't be read. Enter it again." };
  }
  if (row.livekit_trunk_id) await deleteNumberTrunk(row.livekit_trunk_id);
  try {
    const trunk = await sip.createSipOutboundTrunk(trunkName(row), row.sip_address, [row.number], {
      // Calls leave from LiveKit's India servers, next to the phone company. Unset, LiveKit could
      // place them from outside India, and callers heard the voice broken and stuck (30 Oct).
      destinationCountry: "in",
      transport: TRANSPORTS[row.sip_transport],
      authUsername: row.sip_username ?? undefined,
      authPassword: password,
      metadata: JSON.stringify({ phone_number_id: row.id, business_id: row.business_id }),
    });
    return { ok: true, trunkId: trunk.sipTrunkId };
  } catch (err) {
    console.error(`[Numbers] couldn't make the trunk for ${row.id}: ${(err as Error).message}`);
    return { ok: false, error: "Couldn't set the number up on our voice engine. Try again in a moment." };
  }
}

/** Best effort: a trunk left behind dials nothing, since no call names it. */
export async function deleteNumberTrunk(trunkId: string): Promise<void> {
  const sip = sipClient();
  if (!sip) return;
  try {
    await sip.deleteSipTrunk(trunkId);
  } catch (err) {
    console.warn(`[Numbers] couldn't delete trunk ${trunkId}: ${(err as Error).message}`);
  }
}

// LiveKit keeps a caller ringing this long while the worker gets ready: a hosted worker asleep
// between calls takes 10-20 s to wake (setup_inbound.py's RINGING_SECS).
const RINGING_SECS = 40;

/** The ways a phone company may write the number it was rung on; LiveKit matches it as written. */
function numberForms(number: string): string[] {
  const forms = [number, number.slice(1)];
  if (number.startsWith("+91") && number.length === 13) forms.push(number.slice(3), `0${number.slice(3)}`);
  return forms;
}

/**
 * Makes calls to the number ring our engine: an inbound trunk that takes them and a dispatch rule
 * that puts each caller in a room of their own ("in_…", as agent.py expects) with the worker named
 * ENGINE_AGENT_NAME. The rule names the number, not an agent, so who answers is picked as each
 * call comes in (/api/engine/calls/incoming) and follows the number's "Calls for". Replaces the
 * ones it had. Only for a live number: no two businesses have the same one live.
 */
export async function saveNumberIncoming(
  row: Pick<PhoneNumber, "id" | "business_id" | "number" | "provider">
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sip = sipClient();
  if (!sip) return { ok: false, error: "Our voice engine isn't set up on this server yet." };
  await deleteNumberIncoming(row);
  // Only Vobiz's addresses are known (VOBIZ_INBOUND_ADDRESSES, as setup_inbound.py reads it).
  const addresses = row.provider === "vobiz" ? (process.env.VOBIZ_INBOUND_ADDRESSES ?? "").split(",").map((a) => a.trim()).filter(Boolean) : [];
  try {
    const trunk = await sip.createSipInboundTrunk(trunkName(row), numberForms(row.number), {
      allowedAddresses: addresses.length ? addresses : undefined,
      ringingTimeout: RINGING_SECS,
      metadata: JSON.stringify({ phone_number_id: row.id, business_id: row.business_id }),
    });
    const job = { engine: 1, kind: "inbound", phone_number_id: row.id };
    await sip.createSipDispatchRule(
      { type: "individual", roomPrefix: "in_" },
      {
        name: trunkName(row),
        trunkIds: [trunk.sipTrunkId],
        roomConfig: new RoomConfiguration({ agents: [new RoomAgentDispatch({ agentName: engineAgentName(), metadata: JSON.stringify(job) })] }),
      }
    );
    return { ok: true };
  } catch (err) {
    console.error(`[Numbers] couldn't set up incoming calls for ${row.id}: ${(err as Error).message}`);
    // A trunk without its rule would take calls nobody answers.
    await deleteNumberIncoming(row);
    return { ok: false, error: "Couldn't set up incoming calls for the number. Try again in a moment." };
  }
}

/** Best effort, as deleteNumberTrunk: the number's inbound trunk and rule, found by name. */
export async function deleteNumberIncoming(row: Pick<PhoneNumber, "id" | "number">): Promise<void> {
  const sip = sipClient();
  if (!sip) return;
  const name = trunkName(row);
  try {
    const trunks = (await sip.listSipInboundTrunk({ numbers: [row.number] })).filter((t) => t.name === name);
    const rules = trunks.length ? (await sip.listSipDispatchRule({ trunkIds: trunks.map((t) => t.sipTrunkId) })).filter((r) => r.name === name) : [];
    for (const rule of rules) await sip.deleteSipDispatchRule(rule.sipDispatchRuleId);
    for (const trunk of trunks) await sip.deleteSipTrunk(trunk.sipTrunkId);
  } catch (err) {
    console.warn(`[Numbers] couldn't remove incoming calls for ${row.id}: ${(err as Error).message}`);
  }
}
