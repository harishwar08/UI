import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * Each business's WhatsApp token (and its number's PIN), and its Google Calendar refresh token,
 * are stored encrypted with WHATSAPP_TOKEN_KEY, a 32-byte key given as 64 hex characters or
 * base64. AES-256-GCM, so a changed ciphertext fails to decrypt instead of yielding a wrong token.
 *
 * Stored as "v1:<iv>:<tag>:<data>", each part base64: a 12-byte IV and a 16-byte auth tag.
 *
 * Rotating the key: move the old value to WHATSAPP_TOKEN_KEY_PREVIOUS and set a new
 * WHATSAPP_TOKEN_KEY. New values are always sealed with the current key; reading tries the
 * current key, then the previous one, so tokens stored before the switch keep working. Once every
 * stored value has been re-saved under the new key, WHATSAPP_TOKEN_KEY_PREVIOUS can be removed.
 *
 * No associated data (AAD) binds a value to its row: the callers store and read plain strings
 * without a stable context to bind, so adding it would mean changing every caller.
 */

const PREFIX = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function parseKey(name: string, raw: string): Buffer {
  const bytes = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (bytes.length !== 32) throw new Error(`${name} must be 32 bytes, as 64 hex characters or base64`);
  return bytes;
}

/** The key new values are sealed with. */
function currentKey(): Buffer {
  const raw = process.env.WHATSAPP_TOKEN_KEY?.trim();
  if (!raw) throw new Error("WHATSAPP_TOKEN_KEY is not set");
  return parseKey("WHATSAPP_TOKEN_KEY", raw);
}

/** The key before the last rotation, if one is still configured. */
function previousKey(): Buffer | null {
  const raw = process.env.WHATSAPP_TOKEN_KEY_PREVIOUS?.trim();
  return raw ? parseKey("WHATSAPP_TOKEN_KEY_PREVIOUS", raw) : null;
}

export function canEncryptTokens(): boolean {
  try {
    currentKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", currentKey(), iv, { authTagLength: TAG_BYTES });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [PREFIX, iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

function open(key: Buffer, iv: Buffer, tag: Buffer, data: Buffer): string {
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Throws when the key is missing or wrong, or the value was tampered with. */
export function decryptSecret(stored: string): string {
  const parts = stored.split(":");
  const [prefix, ivText, tagText, dataText] = parts;
  if (parts.length !== 4 || prefix !== PREFIX || !ivText || !tagText || !dataText) {
    throw new Error("Not an encrypted WhatsApp secret");
  }
  const iv = Buffer.from(ivText, "base64");
  const tag = Buffer.from(tagText, "base64");
  const data = Buffer.from(dataText, "base64");
  // A short tag would weaken GCM's tamper check, so only the full 16 bytes are accepted.
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error("Not an encrypted WhatsApp secret");

  const key = currentKey(); // missing or malformed: say so, rather than fall back
  try {
    return open(key, iv, tag, data);
  } catch (error) {
    const previous = previousKey();
    if (!previous) throw error;
    try {
      return open(previous, iv, tag, data);
    } catch {
      throw new Error("The secret doesn't decrypt with WHATSAPP_TOKEN_KEY or WHATSAPP_TOKEN_KEY_PREVIOUS");
    }
  }
}
