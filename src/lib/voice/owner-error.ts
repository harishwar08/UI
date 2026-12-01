/**
 * An error as an owner should read it. Owners build and run agents on the platform only, so a
 * message that names a provider we run on ("Cartesia API error (429): ...") becomes plain words
 * about what happened to their call. Anything else, such as our own validation messages, passes
 * through unchanged. Safe in the browser: no server imports.
 */
const PROVIDER = /\b(cartesia|livekit|vertex|gemini|groq|sarvam|deepgram|soniox|vobiz|hugging ?face|supabase)\b/i;

export const SOMETHING_WENT_WRONG = "Something went wrong on our side. Try again in a few minutes.";

export function forOwner(message: string | null | undefined, fallback = SOMETHING_WENT_WRONG): string {
  if (!message) return fallback;
  if (!PROVIDER.test(message)) return message;
  if (/\(429\)|concurrency|too many|rate limit/i.test(message)) return "All lines were busy at that moment. Try again in a few minutes.";
  if (/\(402\)|insufficient|balance|quota/i.test(message)) return "Calls can't go out right now. Try again in a few minutes.";
  if (/number|phone|e\.164|destination/i.test(message)) return "The call couldn't reach that number. Check it and try again.";
  if (/could not reach|fetch failed|timed? ?out|ECONN|ENOTFOUND/i.test(message)) return "We couldn't connect the call. Try again in a moment.";
  return fallback;
}
