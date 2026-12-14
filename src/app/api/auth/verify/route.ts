import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getCanonicalSiteUrl } from "@/lib/auth/security";
import { getSafeNextPath } from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "invite",
  "email_change",
]);

function buildVerifyPageUrl(
  siteUrl: string,
  status: string,
  extra?: Record<string, string>,
): URL {
  const url = new URL("/auth/verify", siteUrl);
  url.searchParams.set("status", status);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) url.searchParams.set(key, value);
    }
  }
  return url;
}

export async function GET(request: NextRequest) {
  const siteUrl = getCanonicalSiteUrl(request);
  const { searchParams } = request.nextUrl;

  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type");
  const code = searchParams.get("code");
  const rawError = searchParams.get("error");
  const rawErrorCode = searchParams.get("error_code");
  const safeNext = getSafeNextPath(searchParams.get("next"), "/account");

  if (rawError || rawErrorCode) {
    const isExpired =
      rawErrorCode === "otp_expired" ||
      rawError?.toLowerCase().includes("expired");
    return NextResponse.redirect(
      buildVerifyPageUrl(siteUrl, isExpired ? "expired" : "invalid", {
        ...(typeParam === "recovery" ? { type: "recovery" } : {}),
      }),
    );
  }

  const client = createRouteSupabaseClient(request);
  if (!client) {
    return NextResponse.redirect(buildVerifyPageUrl(siteUrl, "unconfigured"));
  }

  const { supabase, applyCookies } = client;

  if (tokenHash && typeParam) {
    if (!ALLOWED_OTP_TYPES.has(typeParam as EmailOtpType)) {
      return applyCookies(
        NextResponse.redirect(buildVerifyPageUrl(siteUrl, "invalid")),
      );
    }

    const otpType = typeParam as EmailOtpType;
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });

    if (error || !data.user) {
      const msg = error?.message.toLowerCase() ?? "";
      const status =
        error?.code === "otp_expired" || msg.includes("expired")
          ? "expired"
          : "invalid";
      return applyCookies(
        NextResponse.redirect(
          buildVerifyPageUrl(siteUrl, status, {
            ...(otpType === "recovery" ? { type: "recovery" } : {}),
          }),
        ),
      );
    }

    if (otpType === "recovery" || safeNext === "/reset-password") {
      return applyCookies(
        NextResponse.redirect(new URL("/reset-password", siteUrl)),
      );
    }

    return applyCookies(
      NextResponse.redirect(
        buildVerifyPageUrl(siteUrl, "verified", { next: safeNext }),
      ),
    );
  }

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.user) {
      const msg = error?.message.toLowerCase() ?? "";
      const status = msg.includes("expired") ? "expired" : "invalid";
      return applyCookies(
        NextResponse.redirect(
          buildVerifyPageUrl(siteUrl, status, {
            ...(typeParam === "recovery" || safeNext === "/reset-password"
              ? { type: "recovery" }
              : {}),
          }),
        ),
      );
    }

    if (typeParam === "recovery" || safeNext === "/reset-password") {
      return applyCookies(
        NextResponse.redirect(new URL("/reset-password", siteUrl)),
      );
    }

    return applyCookies(
      NextResponse.redirect(
        buildVerifyPageUrl(siteUrl, "verified", { next: safeNext }),
      ),
    );
  }

  return applyCookies(
    NextResponse.redirect(buildVerifyPageUrl(siteUrl, "invalid")),
  );
}
