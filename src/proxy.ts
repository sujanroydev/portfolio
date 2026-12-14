import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSafeNextPath } from "@/lib/auth/validation";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import {
  AUTH_COOKIE_OPTIONS,
  buildAuthCookieOptions,
} from "@/lib/supabase/cookies";
import { isUserEmailVerified } from "@/lib/supabase/server";

const PROTECTED_PREFIXES = ["/account"];
const AUTH_GUEST_ONLY_PATHS = ["/signin", "/signup", "/forgot-password"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Never interfere with the private /mail dashboard or its API endpoints.
  if (pathname === "/mail" || pathname.startsWith("/mail/") || pathname.startsWith("/api/mail")) {
    return NextResponse.next();
  }

  const config = getSupabasePublicConfig();
  if (!config) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, buildAuthCookieOptions(options));
        }
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Always call getUser() so expired access tokens are refreshed and
  // revoked/invalid sessions are rejected server-side.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  const authenticatedUser = !error && user && isUserEmailVerified(user) ? user : null;

  if (matchesPrefix(pathname, PROTECTED_PREFIXES) && !authenticatedUser) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = "/signin";
    signInUrl.search = "";
    const requestedPath = `${pathname}${request.nextUrl.search}`;
    signInUrl.searchParams.set("next", getSafeNextPath(requestedPath, "/account"));
    if (user && !isUserEmailVerified(user)) {
      signInUrl.searchParams.set("reason", "unverified");
    }

    const redirectResponse = NextResponse.redirect(signInUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  if (AUTH_GUEST_ONLY_PATHS.includes(pathname) && authenticatedUser) {
    const targetPath = getSafeNextPath(
      request.nextUrl.searchParams.get("next"),
      "/account",
    );
    const destinationUrl = new URL(targetPath, request.url);
    const redirectResponse = NextResponse.redirect(destinationUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|html)$).*)",
  ],
};
