import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/database.types";
import { getPublicSupabaseAnonKey, getPublicSupabaseUrl } from "@/lib/env";
import { isPreviewMode, previewClient } from "@/lib/preview/client";

export function createClient() {
  if (isPreviewMode()) return previewClient<ReturnType<typeof createBrowserClient<Database>>>();

  const url = getPublicSupabaseUrl();
  const anonKey = getPublicSupabaseAnonKey();

  if (!url || !anonKey) {
    return null;
  }

  return createBrowserClient<Database>(url, anonKey);
}
