import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { STUDIO_LANGUAGES, type StudioLanguage } from "@/lib/studio/agent-config";
import { clonedVoices } from "@/lib/studio/cloned-voices";
import { studioAccess } from "@/lib/studio/load";
import { listVoices, type ClonedLibraryVoice } from "@/lib/studio/voice-library";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * GET ?agent=<employee id>&language=te: the voices the Voice tab offers for that language, and
 * Repeat Free's cloned voices (`cloned`, every language), which every business may use. A failed
 * clone list leaves `cloned` empty rather than failing the library.
 */
export async function GET(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const params = new URL(request.url).searchParams;
  if (!(await studioAccess(supabase, session, params.get("agent") ?? ""))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const language = params.get("language");
  if (!STUDIO_LANGUAGES.some((l) => l.code === language)) return NextResponse.json({ error: "Unknown language" }, { status: 400 });

  const clones = clonedVoices(supabase).then(
    (voices): ClonedLibraryVoice[] => voices.map((v) => ({ ...v, native: v.language === language })),
    (err: Error) => {
      console.error("[studio] cloned voice list failed:", err.message);
      return [];
    }
  );
  try {
    const [voices, cloned] = await Promise.all([listVoices(language as StudioLanguage), clones]);
    return NextResponse.json({ voices, cloned });
  } catch (err) {
    console.error("[studio] voice list failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not load the voices. Try again in a moment." }, { status: 502 });
  }
}
