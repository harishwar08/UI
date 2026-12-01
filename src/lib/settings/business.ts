import { formatE164PhoneNumber } from "@/lib/phone";

/** GSTIN: 2-digit state code, PAN, entity number, Z, check character. The database checks the same. */
export const GST_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** How many people work at the business, as Business Information offers it. The database checks the same keys. */
export const EMPLOYEE_COUNTS = [
  { value: "1", label: "Just me" },
  { value: "2-10", label: "2–10" },
  { value: "11-50", label: "11–50" },
  { value: "51-200", label: "51–200" },
  { value: "201-1000", label: "201–1,000" },
  { value: "1000+", label: "More than 1,000" },
] as const;

export type BusinessUpdate = {
  name?: string;
  industry?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  gst_number?: string | null;
  website?: string | null;
  founded_year?: number | null;
  employee_count?: string | null;
  description?: string | null;
};

/** "yourbusiness.in" or a full link, as https://yourbusiness.in; "" for none; null when it isn't a website. */
function readWebsite(input: string): string | null {
  if (!input) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    if (!url.hostname.includes(".") || /\s/.test(input)) return null;
    const link = url.toString();
    return url.pathname === "/" && !url.search && !url.hash ? link.slice(0, -1) : link;
  } catch {
    return null;
  }
}

/**
 * The business fields a request changes, checked. Only fields present in the body change,
 * so the old rename-only callers ({ name }) work as before. Empty optional fields clear.
 */
export function readBusinessUpdate(body: Record<string, unknown>): { update: BusinessUpdate } | { error: string } {
  const update: BusinessUpdate = {};
  const text = (key: string) => String(body[key] ?? "").trim();

  if ("name" in body) {
    if (!text("name")) return { error: "Business name is required" };
    update.name = text("name").slice(0, 200);
  }
  // Agents say it ("Priya at Envi (Education)"), so a wrong one picked at sign-up must be fixable.
  if ("businessType" in body) update.industry = text("businessType").replace(/\s+/g, " ").slice(0, 80) || null;
  if ("phone" in body) {
    const phone = text("phone") ? formatE164PhoneNumber(text("phone")) : "";
    if (phone && !/^\+\d{8,15}$/.test(phone)) return { error: "Enter a valid business phone number." };
    update.phone = phone || null;
  }
  if ("email" in body) {
    if (text("email") && !EMAIL.test(text("email"))) return { error: "Enter a valid business email." };
    update.email = text("email").toLowerCase() || null;
  }
  if ("address" in body) {
    if (text("address").length > 300) return { error: "Keep the address under 300 characters." };
    update.address = text("address") || null;
  }
  if ("gstNumber" in body) {
    const gst = text("gstNumber").toUpperCase().replace(/\s+/g, "");
    if (gst && !GST_PATTERN.test(gst)) return { error: "That doesn't look like a GST number (15 characters, like 36ABCDE1234F1Z5)." };
    update.gst_number = gst || null;
  }
  if ("website" in body) {
    const website = readWebsite(text("website"));
    if (website === null || website.length > 200) return { error: "That doesn't look like a website address, like yourbusiness.in." };
    update.website = website || null;
  }
  if ("foundedYear" in body) {
    const year = Number(text("foundedYear"));
    if (text("foundedYear") && !(/^\d{4}$/.test(text("foundedYear")) && year >= 1800 && year <= new Date().getFullYear())) {
      return { error: "Enter the year the business started, like 2015." };
    }
    update.founded_year = text("foundedYear") ? year : null;
  }
  if ("employeeCount" in body) {
    if (text("employeeCount") && !EMPLOYEE_COUNTS.some((c) => c.value === text("employeeCount"))) {
      return { error: "Pick how many people work at the business from the list." };
    }
    update.employee_count = text("employeeCount") || null;
  }
  if ("description" in body) {
    if (text("description").length > 1000) return { error: "Keep what the business does under 1,000 characters." };
    update.description = text("description") || null;
  }
  return Object.keys(update).length ? { update } : { error: "Nothing to save." };
}

/** Whether this database has the phase 26 columns, read from a businesses row. */
export function hasAddressFields(business: object | null | undefined): boolean {
  return !!business && "address" in business && "gst_number" in business;
}

/** Whether this database has the phase 54 columns, read from a businesses row. */
export function hasProfileFields(business: object | null | undefined): boolean {
  return !!business && ["website", "founded_year", "employee_count", "description"].every((key) => key in business);
}
