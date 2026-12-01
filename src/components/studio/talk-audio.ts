/**
 * The browser side of talking to an agent: sends the microphone to Cartesia's agent socket as
 * 16-bit PCM at TALK_RATE and plays the agent's voice back in the same format. Full duplex, as on
 * a phone: the browser's echo cancelling keeps the agent from hearing itself, and Cartesia tells
 * us when the owner talks over it (stopPlayback).
 */

/** The rate both ways; the socket is opened with "pcm_24000". */
export const TALK_RATE = 24000;
/** Cartesia asks for 20–100 ms of audio a message. */
const CHUNK_MS = 40;

// Posts 20 ms frames of microphone audio to the page. Loaded from a blob so it needs no file.
const CAPTURE_WORKLET = `
class TalkCapture extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(Math.round(sampleRate * 0.02)); this.filled = 0; }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.frame[this.filled++] = channel[i];
        if (this.filled === this.frame.length) { this.port.postMessage(this.frame.slice(0)); this.filled = 0; }
      }
    }
    return true;
  }
}
registerProcessor("talk-capture", TalkCapture);
`;

/**
 * `input` at `from` Hz as `to` Hz. Going down averages each output sample's span of input samples,
 * which also filters out high hiss; going up (a Bluetooth headset can run the page at 16 kHz)
 * draws a straight line between neighbours.
 */
function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  if (from < to) {
    const out = new Float32Array(Math.floor((input.length * to) / from));
    for (let i = 0; i < out.length; i++) {
      const at = (i * from) / to;
      const j = Math.floor(at);
      const next = input[Math.min(j + 1, input.length - 1)]!;
      out[i] = input[j]! + (next - input[j]!) * (at - j);
    }
    return out;
  }
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j]!;
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

/** 16-bit little-endian PCM, base64, as the socket takes it. */
function toBase64Pcm(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / samples.length);
}

export class TalkAudio {
  private readonly ctx: AudioContext;
  private stream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private pending: Float32Array[] = [];
  private pendingMs = 0;
  private micRms = 0;
  private muted = false;
  private closed = false;

  private readonly playing = new Set<AudioBufferSourceNode>();
  private nextStart = 0;
  private oddByte: number | null = null;

  /** Must run inside the click that starts the talk, or the browser keeps audio muted. */
  constructor() {
    this.ctx = new AudioContext();
    void this.ctx.resume();
  }

  /**
   * Asks for the microphone. Throws the browser's error if the owner refuses, has none or it's busy,
   * and a "NotSupportedError" where the page can't record (an old browser, or not https).
   */
  async openMicrophone(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || !this.ctx.audioWorklet) throw new DOMException("Can't record here", "NotSupportedError");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    // The talk ended while the browser was asking: let the microphone go at once.
    if (this.closed) {
      stream.getTracks().forEach((track) => track.stop());
      throw new DOMException("The talk ended", "AbortError");
    }
    this.stream = stream;
    const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "application/javascript" }));
    try {
      await this.ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    this.micSource = this.ctx.createMediaStreamSource(this.stream);
    this.worklet = new AudioWorkletNode(this.ctx, "talk-capture");
    this.micSource.connect(this.worklet);
    // The worklet writes no output; connecting it keeps the browser running it.
    this.worklet.connect(this.ctx.destination);
  }

  /** Hands `send` a base64 chunk of the microphone every CHUNK_MS; silence while muted, so the socket stays open. */
  streamTo(send: (base64: string) => void): void {
    if (!this.worklet) return;
    this.worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const frame = this.muted ? new Float32Array(event.data.length) : event.data;
      this.micRms = this.muted ? 0 : rms(event.data);
      this.pending.push(frame);
      this.pendingMs += (frame.length / this.ctx.sampleRate) * 1000;
      if (this.pendingMs < CHUNK_MS) return;
      const joined = new Float32Array(this.pending.reduce((n, f) => n + f.length, 0));
      let at = 0;
      for (const f of this.pending) {
        joined.set(f, at);
        at += f.length;
      }
      this.pending = [];
      this.pendingMs = 0;
      send(toBase64Pcm(resample(joined, this.ctx.sampleRate, TALK_RATE)));
    };
  }

  mute(on: boolean): void {
    this.muted = on;
  }

  /** Queues a piece of the agent's base64 16-bit PCM to play straight after what's already queued. */
  play(base64: string): void {
    if (this.closed) return;
    // iPhones pause the page's audio when the microphone opens.
    if (this.ctx.state === "suspended") void this.ctx.resume();
    const binary = atob(base64);
    const extra = this.oddByte === null ? 0 : 1;
    const bytes = new Uint8Array(binary.length + extra);
    if (this.oddByte !== null) bytes[0] = this.oddByte;
    for (let i = 0; i < binary.length; i++) bytes[i + extra] = binary.charCodeAt(i);

    // A sample split across two pieces is finished by the next one.
    const count = Math.floor(bytes.length / 2);
    this.oddByte = bytes.length % 2 ? bytes[bytes.length - 1]! : null;
    if (!count) return;

    const view = new DataView(bytes.buffer, 0, count * 2);
    const buffer = this.ctx.createBuffer(1, count, TALK_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) channel[i] = view.getInt16(i * 2, true) / 32768;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.ctx.destination);
    // A little headroom when starting from quiet, so network jitter doesn't leave gaps.
    const at = Math.max(this.ctx.currentTime + 0.12, this.nextStart);
    source.start(at);
    this.nextStart = at + buffer.duration;
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
  }

  /** Silences the agent at once: the owner talked over it. */
  stopPlayback(): void {
    for (const source of this.playing) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Not started yet.
      }
    }
    this.playing.clear();
    this.nextStart = 0;
    this.oddByte = null;
  }

  /** How loud the owner is right now, about 0 to 1. */
  micLevel(): number {
    return Math.min(1, this.micRms * 8);
  }

  /**
   * Lets the microphone go and stops. With `finishSpeaking`, what the agent has already sent plays
   * out first: its goodbye arrives just before the agent hangs up.
   */
  close(finishSpeaking = false): void {
    if (this.closed) return;
    this.closed = true;
    if (this.worklet) this.worklet.port.onmessage = null;
    this.worklet?.disconnect();
    this.micSource?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    const left = finishSpeaking ? Math.max(0, this.nextStart - this.ctx.currentTime) : 0;
    const stop = () => {
      this.stopPlayback();
      this.ctx.close().catch(() => {});
    };
    if (left > 0) setTimeout(stop, left * 1000 + 100);
    else stop();
  }
}
