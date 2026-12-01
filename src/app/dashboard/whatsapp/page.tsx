import { redirect } from "next/navigation";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** WhatsApp moved under Integrations; old links and bookmarks land there, query and all. */
export default async function OldWhatsAppPage({ searchParams }: PageProps) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, v);
  }
  const query = params.toString();
  redirect(`/dashboard/integrations/whatsapp${query ? `?${query}` : ""}`);
}
