/**
 * The browser side of talking to an agent on our own engine (docs/10, E8): joins the talk's
 * LiveKit room with the token the platform gave, sends the microphone and plays the agent. The
 * worker publishes the conversation into the room as it goes (LiveKit's "lk.transcription" text
 * streams) and whether the agent is speaking (its "lk.agent.state" attribute), so the panel shows
 * the same things it shows for Cartesia's socket.
 */

import { DisconnectReason, Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";

/** How long the agent has to come into the room after the browser joins. */
const AGENT_WAIT_MS = 20_000;

export type EngineTalkEnd = "agent" | "dropped" | "no_agent";

export type EngineTalkHandlers = {
  /** A line of the conversation so far, keyed so each update replaces the one before. */
  onLine: (key: string, role: "agent" | "caller", text: string) => void;
  onSpeaking: (speaking: boolean) => void;
  /** The talk ended without the owner ending it. */
  onEnded: (why: EngineTalkEnd) => void;
};

/** How loud a stream is right now, about 0 to 1, from an analyser on it. */
function meter(ctx: AudioContext, track: MediaStreamTrack): () => number {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
    return Math.min(1, Math.sqrt(sum / samples.length) * 8);
  };
}

export class EngineTalk {
  private readonly room = new Room({ audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  private readonly ctx: AudioContext;
  private readonly players: HTMLMediaElement[] = [];
  private mic: (() => number) | null = null;
  private agent: (() => number) | null = null;
  private agentWait: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  /** Must run inside the click that starts the talk, or the browser keeps audio muted. */
  constructor(private readonly handlers: EngineTalkHandlers) {
    this.ctx = new AudioContext();
    void this.ctx.resume();
  }

  async connect(url: string, token: string): Promise<void> {
    const room = this.room;
    room.registerTextStreamHandler("lk.transcription", async (reader, from) => {
      const role = from.identity === room.localParticipant.identity ? "caller" : "agent";
      const key = `${role}:${reader.info.attributes?.["lk.segment_id"] ?? reader.info.id}`;
      // The agent's words arrive as they are spoken; the caller's as whole guesses that replace each other.
      let text = "";
      for await (const chunk of reader) {
        if (this.closed) return;
        text += chunk;
        this.handlers.onLine(key, role, text);
      }
    });
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio || this.closed) return;
      const element = track.attach();
      element.hidden = true;
      document.body.appendChild(element);
      this.players.push(element);
      this.agent = meter(this.ctx, track.mediaStreamTrack);
    });
    room.on(RoomEvent.ParticipantConnected, (participant) => {
      if (participant.isAgent && this.agentWait) clearTimeout(this.agentWait);
    });
    room.on(RoomEvent.ParticipantAttributesChanged, (changed, participant) => {
      if (participant.isAgent && "lk.agent.state" in changed) this.handlers.onSpeaking(changed["lk.agent.state"] === "speaking");
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (this.closed) return;
      // The worker deletes the room when the agent hangs up.
      this.handlers.onEnded(reason === DisconnectReason.ROOM_DELETED ? "agent" : "dropped");
    });

    await room.connect(url, token);
    await room.startAudio();
    await room.localParticipant.setMicrophoneEnabled(true);
    const published = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
    if (published) this.mic = meter(this.ctx, published.mediaStreamTrack);
    // The worker took the job before the browser was given its token, so it should be in the room already.
    if (![...room.remoteParticipants.values()].some((p) => p.isAgent)) {
      this.agentWait = setTimeout(() => {
        if (!this.closed) this.handlers.onEnded("no_agent");
      }, AGENT_WAIT_MS);
    }
  }

  micLevel(): number {
    return this.mic?.() ?? 0;
  }

  agentLevel(): number {
    return this.agent?.() ?? 0;
  }

  mute(on: boolean): void {
    void this.room.localParticipant.setMicrophoneEnabled(!on);
  }

  /** Leaves the room, which ends the talk for the worker too. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.agentWait) clearTimeout(this.agentWait);
    void this.room.disconnect();
    for (const element of this.players) element.remove();
    this.ctx.close().catch(() => {});
  }
}
