/**
 * The browser side of a voice conversation with the landing-page guide: hears the visitor
 * through the microphone, cuts their speech into utterances, and plays Priya's streamed voice.
 *
 * It is half-duplex: while Priya thinks or speaks the microphone is ignored, so her own voice
 * leaking from the speakers can't be taken for the visitor. The visitor interrupts by tapping.
 */

/** How long a pause ends an utterance. Shorter answers sooner but cuts off people who pause. */
const END_SILENCE_MS = 600;
/** Shorter bursts (a click, a cough) are dropped instead of sent. */
const MIN_SPEECH_MS = 300;
const MAX_UTTERANCE_MS = 20_000;
/** Kept from just before speech is detected, so the first syllable isn't clipped. */
const PRE_ROLL_MS = 300;
/** Speech must be this loud at least, however quiet the room is (RMS of samples in -1..1). */
const MIN_THRESHOLD = 0.012;
/** The rate Sarvam hears best at. */
const UPLOAD_RATE = 16000;

// Posts 20 ms frames of microphone audio to the page. Loaded from a blob so it needs no file.
const CAPTURE_WORKLET = `
class GuideCapture extends AudioWorkletProcessor {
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
registerProcessor("guide-capture", GuideCapture);
`;

export type GuideAudioEvents = {
  /** The visitor started talking. */
  onSpeechStart: () => void;
  /** What sounded like speech was too short to send; listening carries on. */
  onSpeechDropped: () => void;
  /** The visitor finished an utterance: a 16 kHz mono WAV. Listening stops until listen(). */
  onUtterance: (wav: Blob) => void;
  /** Everything queued after endOfReply() has finished playing. */
  onPlaybackEnd: () => void;
};

function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / samples.length);
}

function concat(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
  let at = 0;
  for (const frame of frames) {
    out.set(frame, at);
    at += frame.length;
  }
  return out;
}

/** Averages each output sample's span of input samples, which also filters out high hiss. */
function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from <= to) return input;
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

function toWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export class GuideAudio {
  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  private readonly analyser: AnalyserNode;
  private readonly levelBuffer: Float32Array<ArrayBuffer>;
  private stream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;

  private listening = false;
  private capturing = false;
  private preRoll: Float32Array[] = [];
  private captured: Float32Array[] = [];
  private loudFrames = 0;
  private silentMs = 0;
  private speechMs = 0;
  private capturedMs = 0;
  private noiseFloor = 0.004;
  private micRms = 0;

  private readonly playing = new Set<AudioBufferSourceNode>();
  private nextStart = 0;
  private oddByte: number | null = null;
  private replyComplete = true;

  /** Must run inside the click that starts the call, or the browser keeps audio muted. */
  constructor(private readonly events: GuideAudioEvents) {
    this.ctx = new AudioContext();
    void this.ctx.resume();
    this.output = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.levelBuffer = new Float32Array(this.analyser.fftSize);
    this.output.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  /** Asks for the microphone. Throws if the visitor refuses or has none. */
  async openMicrophone(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "application/javascript" }));
    try {
      await this.ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    this.micSource = this.ctx.createMediaStreamSource(this.stream);
    this.worklet = new AudioWorkletNode(this.ctx, "guide-capture");
    this.worklet.port.onmessage = (event: MessageEvent<Float32Array>) => this.onFrame(event.data);
    this.micSource.connect(this.worklet);
    // The worklet writes no output; connecting it keeps the browser running it.
    this.worklet.connect(this.ctx.destination);
  }

  /** Starts or stops taking the visitor's speech. Starting forgets any half-heard utterance. */
  listen(on: boolean): void {
    this.listening = on;
    this.capturing = false;
    this.preRoll = [];
    this.captured = [];
    this.loudFrames = 0;
  }

  private onFrame(frame: Float32Array): void {
    const level = rms(frame);
    this.micRms = level;
    if (!this.listening) return;

    const frameMs = (frame.length / this.ctx.sampleRate) * 1000;
    const threshold = Math.max(MIN_THRESHOLD, this.noiseFloor * 3);

    if (!this.capturing) {
      this.preRoll.push(frame);
      if (this.preRoll.length * frameMs > PRE_ROLL_MS) this.preRoll.shift();
      if (level > threshold) {
        this.loudFrames += 1;
      } else {
        this.loudFrames = 0;
        // Follows the room's background noise while nobody is talking.
        this.noiseFloor = this.noiseFloor * 0.95 + level * 0.05;
      }
      if (this.loudFrames >= 3) {
        this.capturing = true;
        this.captured = [...this.preRoll];
        this.preRoll = [];
        this.speechMs = this.loudFrames * frameMs;
        this.silentMs = 0;
        this.capturedMs = this.captured.length * frameMs;
        this.events.onSpeechStart();
      }
      return;
    }

    this.captured.push(frame);
    this.capturedMs += frameMs;
    if (level > threshold * 0.7) {
      this.silentMs = 0;
      this.speechMs += frameMs;
    } else {
      this.silentMs += frameMs;
    }
    if (this.silentMs < END_SILENCE_MS && this.capturedMs < MAX_UTTERANCE_MS) return;

    if (this.speechMs < MIN_SPEECH_MS) {
      this.listen(true);
      this.events.onSpeechDropped();
      return;
    }
    const samples = downsample(concat(this.captured), this.ctx.sampleRate, UPLOAD_RATE);
    const rate = this.ctx.sampleRate < UPLOAD_RATE ? this.ctx.sampleRate : UPLOAD_RATE;
    this.listen(false);
    this.events.onUtterance(toWav(samples, rate));
  }

  /** A new reply's audio is about to arrive. */
  startReply(): void {
    this.replyComplete = false;
  }

  /** Queues a piece of base64 16-bit PCM to play straight after what's already queued. */
  play(base64: string, rate: number): void {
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
    const buffer = this.ctx.createBuffer(1, count, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) channel[i] = view.getInt16(i * 2, true) / 32768;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.output);
    const at = Math.max(this.ctx.currentTime + 0.06, this.nextStart);
    source.start(at);
    this.nextStart = at + buffer.duration;
    this.playing.add(source);
    source.onended = () => {
      this.playing.delete(source);
      this.checkFinished();
    };
  }

  /** No more audio is coming for this reply; onPlaybackEnd fires once the queue drains. */
  endOfReply(): void {
    this.replyComplete = true;
    this.oddByte = null;
    this.checkFinished();
  }

  private checkFinished(): void {
    if (this.replyComplete && this.playing.size === 0) {
      this.replyComplete = false;
      this.events.onPlaybackEnd();
    }
  }

  /** Silences Priya at once, e.g. when the visitor interrupts. Fires no onPlaybackEnd. */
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
    this.replyComplete = false;
  }

  /** How loud the visitor is right now, about 0 to 1. */
  micLevel(): number {
    return Math.min(1, this.micRms * 8);
  }

  /** How loud Priya is right now, about 0 to 1. */
  voiceLevel(): number {
    if (!this.playing.size) return 0;
    this.analyser.getFloatTimeDomainData(this.levelBuffer);
    return Math.min(1, rms(this.levelBuffer) * 5);
  }

  close(): void {
    this.listening = false;
    this.stopPlayback();
    if (this.worklet) this.worklet.port.onmessage = null;
    this.worklet?.disconnect();
    this.micSource?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    void this.ctx.close();
  }
}
