import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  exchangeGoogleCodeForTokens,
  fetchGoogleUserInfo,
  getGoogleOAuthConfig,
  upsertGoogleProfileInSupabase,
} from "@/lib/auth/google";
import { getCanonicalSiteUrl } from "@/lib/auth/security";
import {
  AUTH_SESSION_COOKIE,
  createSignedSessionToken,
  getSessionCookieOptions,
  OAUTH_STATE_COOKIE,
  verifySignedOAuthState,
} from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectWithError(siteUrl: string, errorCode: string): NextResponse {
  const signInUrl = new URL("/signin", siteUrl);
  signInUrl.searchParams.set("error", errorCode);
  const response = NextResponse.redirect(signInUrl);
  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const siteUrl = getCanonicalSiteUrl(request);
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");

  if (oauthError) {
    const reason =
      oauthError === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    return redirectWithError(siteUrl, reason);
  }

  if (!code || !state) {
    return redirectWithError(siteUrl, "oauth_missing_code");
  }

  const storedState = verifySignedOAuthState(
    request.cookies.get(OAUTH_STATE_COOKIE)?.value,
  );
  if (!storedState) {
    return redirectWithError(siteUrl, "oauth_exchange_failed");
  }

  const expectedStateBuf = Buffer.from(storedState.state);
  const receivedStateBuf = Buffer.from(state);
  if (
    expectedStateBuf.length !== receivedStateBuf.length ||
    !timingSafeEqual(expectedStateBuf, receivedStateBuf)
  ) {
    return redirectWithError(siteUrl, "oauth_exchange_failed");
  }

  const googleConfig = getGoogleOAuthConfig();
  if (!googleConfig) {
    return redirectWithError(siteUrl, "auth_unconfigured");
  }

  const redirectUri = `${siteUrl}/auth/callback`;
  const tokens = await exchangeGoogleCodeForTokens({
    code,
    codeVerifier: storedState.verifier,
    redirectUri,
    clientId: googleConfig.clientId,
    clientSecret: googleConfig.clientSecret,
  });

  if (!tokens) {
    return redirectWithError(siteUrl, "oauth_exchange_failed");
  }

  const googleUser = await fetchGoogleUserInfo(tokens.accessToken);
  if (!googleUser || !googleUser.emailVerified) {
    return redirectWithError(siteUrl, "oauth_exchange_failed");
  }

  const profile = await upsertGoogleProfileInSupabase(googleUser);
  if (!profile) {
    return redirectWithError(siteUrl, "oauth_profile_failed");
  }

  const session = createSignedSessionToken(profile.id, "google");
  if (!session) {
    return redirectWithError(siteUrl, "auth_unconfigured");
  }

  const safeNext = getSafeNextPath(storedState.next, "/");
  const destination = new URL(safeNext, siteUrl);
  const response = NextResponse.redirect(destination);

  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  });
  response.cookies.set(
    AUTH_SESSION_COOKIE,
    session.token,
    getSessionCookieOptions(),
  );
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0",
  );
  return response;
}
