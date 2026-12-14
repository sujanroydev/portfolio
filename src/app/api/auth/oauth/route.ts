import { NextResponse, type NextRequest } from "next/server";
import {
  buildGoogleAuthorizeUrl,
  generatePkcePair,
  getGoogleOAuthConfig,
} from "@/lib/auth/google";
import {
  getAuthClientIp,
  getCanonicalSiteUrl,
  isAuthRateLimited,
} from "@/lib/auth/security";
import {
  createSignedOAuthState,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_DURATION,
} from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_IP_LIMIT = 20;

export async function GET(request: NextRequest) {
  const siteUrl = getCanonicalSiteUrl(request);
  const safeNext = getSafeNextPath(
    request.nextUrl.searchParams.get("next"),
    "/",
  );
  const provider = request.nextUrl.searchParams.get("provider");

  if (provider !== "google") {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "oauth_provider");
    return NextResponse.redirect(errorUrl);
  }

  const clientIp = getAuthClientIp(request);
  if (isAuthRateLimited("oauth-ip", clientIp, OAUTH_IP_LIMIT)) {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "rate_limited");
    return NextResponse.redirect(errorUrl);
  }

  const googleConfig = getGoogleOAuthConfig();
  const adminClient = createAdminSupabaseClient();
  if (!googleConfig || !adminClient) {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "auth_unconfigured");
    return NextResponse.redirect(errorUrl);
  }

  const { state, codeVerifier, codeChallenge } = generatePkcePair();
  const signedState = createSignedOAuthState(state, codeVerifier, safeNext);
  if (!signedState) {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "auth_unconfigured");
    return NextResponse.redirect(errorUrl);
  }

  const redirectUri = `${siteUrl}/auth/callback`;
  const authorizeUrl = buildGoogleAuthorizeUrl({
    clientId: googleConfig.clientId,
    redirectUri,
    state,
    codeChallenge,
  });

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(OAUTH_STATE_COOKIE, signedState, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: OAUTH_STATE_DURATION,
  });
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0",
  );
  return response;
}
