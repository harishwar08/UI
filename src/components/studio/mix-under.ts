/**
 * A spoken line with a background sound under it, mixed in the browser as a call plays them: the
 * sound loops at `volume` from a moment before the agent speaks until a moment after, fading in
 * and out. Comes back as a WAV the sample player can play like any other sample.
 */
export async function mixUnder(line: Blob, soundUrl: string, volume: number): Promise<Blob> {
  const res = await fetch(soundUrl);
  if (!res.ok) throw new Error(`Could not load ${soundUrl}`);
  const [voice, sound] = await Promise.all([decode(await line.arrayBuffer()), decode(await res.arrayBuffer())]);

  const lead = 1;
  const tail = 1.5;
  const length = lead + voice.duration + tail;
  const context = new OfflineAudioContext(1, Math.ceil(length * RATE), RATE);

  const bed = context.createBufferSource();
  bed.buffer = sound;
  bed.loop = true;
  const level = context.createGain();
  level.gain.setValueAtTime(0, 0);
  level.gain.linearRampToValueAtTime(volume, 0.5);
  level.gain.setValueAtTime(volume, length - 1);
  level.gain.linearRampToValueAtTime(0, length);
  bed.connect(level).connect(context.destination);
  bed.start(0);

  const speech = context.createBufferSource();
  speech.buffer = voice;
  speech.connect(context.destination);
  speech.start(lead);

  return wav(await context.startRendering());
}

const RATE = 24000;

function decode(data: ArrayBuffer): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, RATE).decodeAudioData(data);
}

/** 16-bit mono PCM in a WAV file. */
function wav(buffer: AudioBuffer): Blob {
  const samples = buffer.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([out.buffer], { type: "audio/wav" });
}
