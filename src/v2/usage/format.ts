/** "₹1,234.50": paise as owners read them (the same rule as lib/billing/credits formatRupees, safe for the browser). */
export function rupees(paise: number): string {
  const value = Math.abs(paise) / 100;
  const amount = value.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });
  return `${paise < 0 ? "−" : ""}₹${amount}`;
}
