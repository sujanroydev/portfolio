import { NextResponse, type NextRequest } from "next/server";
import { getCanonicalSiteUrl } from "@/lib/auth/security";
import { getSafeNextPath } from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const siteUrl = getCanonicalSiteUrl(request);
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const safeNext = getSafeNextPath(searchParams.get("next"), "/account");

  if (oauthError) {
    const reason =
      oauthError === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    const signInUrl = new URL("/signin", siteUrl);
    signInUrl.searchParams.set("error", reason);
    return NextResponse.redirect(signInUrl);
  }

  if (!code) {
    const signInUrl = new URL("/signin", siteUrl);
    signInUrl.searchParams.set("error", "oauth_missing_code");
    return NextResponse.redirect(signInUrl);
  }

  const client = createRouteSupabaseClient(request);
  if (!client) {
    const signInUrl = new URL("/signin", siteUrl);
    signInUrl.searchParams.set("error", "auth_unconfigured");
    return NextResponse.redirect(signInUrl);
  }

  const { supabase, applyCookies } = client;
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    const signInUrl = new URL("/signin", siteUrl);
    signInUrl.searchParams.set("error", "oauth_exchange_failed");
    return applyCookies(NextResponse.redirect(signInUrl));
  }

  const destination = new URL(safeNext, siteUrl);
  return applyCookies(NextResponse.redirect(destination));
}
