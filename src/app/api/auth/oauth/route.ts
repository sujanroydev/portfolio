import { NextResponse, type NextRequest } from "next/server";
import {
  getAuthClientIp,
  getCanonicalSiteUrl,
  isAuthRateLimited,
} from "@/lib/auth/security";
import { getSafeNextPath } from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_IP_LIMIT = 20;

export async function GET(request: NextRequest) {
  const siteUrl = getCanonicalSiteUrl(request);
  const safeNext = getSafeNextPath(
    request.nextUrl.searchParams.get("next"),
    "/account",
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

  const client = createRouteSupabaseClient(request);
  if (!client) {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "auth_unconfigured");
    return NextResponse.redirect(errorUrl);
  }

  const { supabase, applyCookies } = client;
  const redirectTo = `${siteUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: {
        access_type: "offline",
        prompt: "select_account",
      },
    },
  });

  if (error || !data?.url) {
    const errorUrl = new URL("/signin", siteUrl);
    errorUrl.searchParams.set("error", "oauth_start_failed");
    return applyCookies(NextResponse.redirect(errorUrl));
  }

  return applyCookies(NextResponse.redirect(data.url));
}
