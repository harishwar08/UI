import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { MUST_CHANGE_PASSWORD } from "@/lib/auth/password";
import { HOME_PATH, ONBOARDING_PATH } from "@/lib/auth/roles";
import { isPreviewMode } from "@/lib/preview/client";

export async function updateSession(request: NextRequest) {
  // ui-v2 preview: always signed in, so /login and /signup go straight to the dashboard.
  if (isPreviewMode()) {
    const { pathname } = request.nextUrl;
    if (pathname === "/login" || pathname === "/signup") return NextResponse.redirect(new URL(HOME_PATH, request.url));
    return NextResponse.next({ request });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || url.includes("your-project")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });
  let noCache: Record<string, string> = {};

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        // Never cached, or a CDN could hand one person's session to someone else.
        noCache = headers;
        Object.entries(headers).forEach(([key, value]) => supabaseResponse.headers.set(key, value));
      },
    },
  });

  // A redirect keeps the cookies a refresh just set; dropped, the browser holds on to a spent
  // refresh token and the session can end.
  const redirect = (to: URL) => {
    const response = NextResponse.redirect(to);
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    Object.entries(noCache).forEach(([key, value]) => response.headers.set(key, value));
    return response;
  };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtected = pathname.startsWith(HOME_PATH) || pathname.startsWith(ONBOARDING_PATH);

  if (!user && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return redirect(loginUrl);
  }

  // A login still on a password someone else chose gets its own before anything else.
  if (user && isProtected && user.user_metadata?.[MUST_CHANGE_PASSWORD] === true) {
    const chooseUrl = request.nextUrl.clone();
    chooseUrl.pathname = "/reset-password";
    chooseUrl.search = "?first=1";
    return redirect(chooseUrl);
  }

  // Already signed in: the dashboard, which sends an account without a business on to onboarding.
  if (user && (pathname === "/login" || pathname === "/signup")) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = HOME_PATH;
    homeUrl.search = "";
    return redirect(homeUrl);
  }

  return supabaseResponse;
}
