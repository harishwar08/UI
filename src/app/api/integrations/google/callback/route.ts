import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { exchangeCode, getGoogleConfig, GOOGLE_STATE_COOKIE } from "@/lib/google/calendar";
import { calendarUrl, googleRedirectUri } from "@/lib/google/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEncryptTokens, encryptSecret } from "@/lib/whatsapp/token-crypto";

function finish(request: Request, params: Record<string, string>) {
  const response = NextResponse.redirect(calendarUrl(request, params));
  response.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/integrations/google" });
  return response;
}

export async function GET(request: Request) {
  const config = getGoogleConfig();
  if (!config) return finish(request, { google: "not_configured" });

  const url = new URL(request.url);
  const cookieState = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${GOOGLE_STATE_COOKIE}=`))
    ?.slice(GOOGLE_STATE_COOKIE.length + 1);

  if (url.searchParams.get("error")) return finish(request, { google: "cancelled" });
  if (!cookieState || url.searchParams.get("state") !== cookieState) {
    return finish(request, { google: "error", reason: "The sign-in expired. Please try again." });
  }

  const code = url.searchParams.get("code");
  const session = await getSessionContext();
  const supabase = createAdminClient();
  if (!code || !session || !supabase) return finish(request, { google: "error", reason: "Please sign in and try again." });

  const businessId = primaryBusinessId(await getAccessScope(supabase, session));
  if (!businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return finish(request, { google: "not_owner" });
  }
  if (!canEncryptTokens()) {
    return finish(request, { google: "error", reason: "The platform can't store calendar access safely yet (WHATSAPP_TOKEN_KEY)." });
  }

  try {
    const { refreshToken, email } = await exchangeCode(config, code, googleRedirectUri(request));
    const { error } = await supabase.from("google_calendar_connections").upsert(
      {
        business_id: businessId,
        google_email: email,
        calendar_id: "primary",
        refresh_token_encrypted: encryptSecret(refreshToken),
        connected_by: session.userId,
        last_error: null,
      },
      { onConflict: "business_id" }
    );
    if (error) throw new Error(error.message);
    // Agents that book visits now say the agreed time back.
    after(() => syncBusinessAgents(supabase, businessId));
    return finish(request, { google: "connected" });
  } catch (err) {
    console.error("[Google Calendar connect] Failed:", err);
    return finish(request, { google: "error", reason: (err as Error).message.slice(0, 200) });
  }
}
