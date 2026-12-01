/**
 * Phone numbers a Studio agent may transfer calls to, in a form both the browser and the server
 * can read: the editor shows what an owner typed as the number a call would ring, and the
 * compiler and the code-call route use the same reading. No server code here.
 */

/**
 * The number as E.164 when it is an Indian number a transfer can ring (a mobile or a landline
 * with its area code), or null. "+91 80 6535 4620", "080 6535 4620", "011 2345 6789",
 * "+91 (0)40 2345 6789" and "98765 43210" all read.
 */
export function transferNumber(input: string): string | null {
  const digits = input.trim().replace(/[\s().-]/g, "");
  const dialled = digits.startsWith("+91") ? digits.slice(3) : digits.startsWith("0091") ? digits.slice(4) : digits.replace(/^91(?=\d{10}$)/, "");
  // The trunk 0 before an area code, written after +91 too.
  const national = dialled.replace(/^0(?=\d{10}$)/, "");
  return /^[1-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

/** The number with all but its last four digits hidden, for showing it back. */
export function maskedPhone(phone: string): string {
  return `${phone.slice(0, 3)} ••••• •${phone.slice(-4)}`;
}
