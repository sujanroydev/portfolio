import { NextResponse, type NextRequest } from "next/server";
import { verifySessionFromRequest } from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";

const PROTECTED_PREFIXES = ["/account", "/owner"];
const AUTH_GUEST_ONLY_PATHS = ["/signin", "/signup", "/forgot-password"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Never interfere with the private /mail dashboard or its API endpoints.
  if (
    pathname === "/mail" ||
    pathname.startsWith("/mail/") ||
    pathname.startsWith("/api/mail")
  ) {
    return NextResponse.next();
  }

  const session = verifySessionFromRequest(request);
  const authenticated = Boolean(session);

  if (matchesPrefix(pathname, PROTECTED_PREFIXES) && !authenticated) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = "/signin";
    signInUrl.search = "";
    const requestedPath = `${pathname}${request.nextUrl.search}`;
    signInUrl.searchParams.set("next", getSafeNextPath(requestedPath, "/account"));
    return NextResponse.redirect(signInUrl);
  }

  if (AUTH_GUEST_ONLY_PATHS.includes(pathname) && authenticated) {
    const targetPath = getSafeNextPath(
      request.nextUrl.searchParams.get("next"),
      "/",
    );
    return NextResponse.redirect(new URL(targetPath, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|html)$).*)",
  ],
};
