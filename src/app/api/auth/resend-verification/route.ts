import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getAuthClientIp,
  getCanonicalSiteUrl,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESEND_IP_LIMIT = 5;
const RESEND_EMAIL_LIMIT = 3;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const client = createRouteSupabaseClient(request);
  if (!client) {
    return authJsonResponse(
      { message: "Authentication is not configured yet." },
      503,
    );
  }

  const clientIp = getAuthClientIp(request);
  if (isAuthRateLimited("resend-ip", clientIp, RESEND_IP_LIMIT)) {
    return authJsonResponse(
      { message: "Too many verification email requests. Please wait before trying again." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid request payload." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return authJsonResponse({ message: "Invalid request payload." }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawEmail = typeof record.email === "string" ? record.email : "";

  const emailError = validateEmail(rawEmail);
  if (emailError) {
    return authJsonResponse({ message: emailError, field: "email" }, 400);
  }

  const email = normalizeEmail(rawEmail);
  if (isAuthRateLimited("resend-email", email, RESEND_EMAIL_LIMIT)) {
    return authJsonResponse(
      { message: "Too many verification requests for this email. Please wait before trying again." },
      429,
    );
  }

  const siteUrl = getCanonicalSiteUrl(request);
  const { supabase, applyCookies } = client;

  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${siteUrl}/auth/verify`,
    },
  });

  if (error && error.status === 429) {
    return applyCookies(
      authJsonResponse(
        { message: "Please wait a moment before requesting another verification email." },
        429,
      ),
    );
  }

  return applyCookies(
    authJsonResponse(
      {
        message:
          "If an unverified account exists for this email, a new verification link has been sent from hello@sujanroy.in.",
      },
      200,
    ),
  );
}
