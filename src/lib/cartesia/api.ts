/** Cartesia's API. Kept apart from client.ts so the landing page's voice guide can use it without the call code. */
export const CARTESIA_API = "https://api.cartesia.ai";

/**
 * The voice model for previews, the same one the engine voices calls with (VOICE_TTS_MODEL in
 * voice-agent/agent.py). sonic-3.6 is what Cartesia's own agents use: on the same text and voice
 * its pitch moves ~9 semitones per reply against ~6.5 for sonic-3, which callers heard as flat.
 */
export const SONIC_MODEL = "sonic-3.6";
