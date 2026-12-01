export function formatE164PhoneNumber(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (cleaned.startsWith("+")) {
    return cleaned;
  }
  // Default to India (+91) if 10-digit mobile or Bangalore landline without country code
  if (/^\d{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  // If starts with 0 (e.g. 08064266290), replace leading 0 with +91
  if (/^0\d{10}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  return cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
}

/** The number in E.164 (+919876543210), or null when it can't be a real phone number. */
export function toE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const formatted = formatE164PhoneNumber(phone.trim());
  return /^\+[1-9]\d{7,14}$/.test(formatted) ? formatted : null;
}

/** The ways one Indian number may have been stored on a lead, for finding the lead by number. */
export function storedPhoneVariants(e164: string): string[] {
  const variants = new Set([e164, e164.slice(1)]);
  const national = /^\+91(\d{10})$/.exec(e164)?.[1];
  if (national) {
    variants.add(national);
    variants.add(`0${national}`);
  }
  return [...variants];
}
