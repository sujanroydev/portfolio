import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { verifySessionFromRequest } from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import {
  AUTH_COOKIE_OPTIONS,
  buildAuthCookieOptions,
} from "@/lib/supabase/cookies";
import { isUserEmailVerified } from "@/lib/supabase/server";

const PROTECTED_PREFIXES = ["/account", "/owner"];
const AUTH_GUEST_ONLY_PATHS = ["/signin", "/signup", "/forgot-password"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Never interfere with the private /mail dashboard or its API endpoints.
  if (
    pathname === "/mail" ||
    pathname.startsWith("/mail/") ||
    pathname.startsWith("/api/mail")
  ) {
    return NextResponse.next();
  }

  const oauthSession = verifySessionFromRequest(request);
  const config = getSupabasePublicConfig();
  let response = NextResponse.next({ request });
  let authenticated = Boolean(oauthSession);
  let unverifiedSupabaseUser = false;

  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (!authenticated && config && hasSupabaseCookie) {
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

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (!error && user) {
      if (isUserEmailVerified(user)) {
        authenticated = true;
      } else {
        unverifiedSupabaseUser = true;
      }
    }
  }

  if (matchesPrefix(pathname, PROTECTED_PREFIXES) && !authenticated) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = "/signin";
    signInUrl.search = "";
    const requestedPath = `${pathname}${request.nextUrl.search}`;
    signInUrl.searchParams.set("next", getSafeNextPath(requestedPath, "/account"));
    if (unverifiedSupabaseUser) {
      signInUrl.searchParams.set("reason", "unverified");
    }

    const redirectResponse = NextResponse.redirect(signInUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  if (AUTH_GUEST_ONLY_PATHS.includes(pathname) && authenticated) {
    const targetPath = getSafeNextPath(
      request.nextUrl.searchParams.get("next"),
      "/",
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
