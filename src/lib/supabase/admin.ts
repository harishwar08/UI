import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { getPublicSupabaseUrl, getServiceRoleKey } from "@/lib/env";
import { isPreviewMode, previewClient } from "@/lib/preview/client";

export function createAdminClient() {
  if (isPreviewMode()) return previewClient<ReturnType<typeof createClient<Database>>>();

  const url = getPublicSupabaseUrl();
  const serviceRoleKey = getServiceRoleKey();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
