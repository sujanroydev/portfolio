import type { NextRequest } from "next/server";
import { issueAndSendEmailOtp } from "@/lib/auth/otp";
import {
  authJsonResponse,
  getAuthClientIp,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESEND_IP_LIMIT = 5;
const RESEND_EMAIL_LIMIT = 3;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return authJsonResponse(
      { message: "Authentication database is not configured yet." },
      503,
    );
  }

  const clientIp = getAuthClientIp(request);
  if (isAuthRateLimited("resend-ip", clientIp, RESEND_IP_LIMIT)) {
    return authJsonResponse(
      {
        message:
          "Too many verification code requests. Please wait before trying again.",
      },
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
      {
        message:
          "Too many verification requests for this email. Please wait before trying again.",
      },
      429,
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("full_name, email_verified")
    .eq("email", email)
    .maybeSingle();

  if (profile && !profile.email_verified) {
    const result = await issueAndSendEmailOtp({
      email,
      fullName: profile.full_name,
      purpose: "signup_verify",
    });

    if (!result.ok && result.status === 503) {
      return authJsonResponse({ message: result.message }, 503);
    }
  }

  return authJsonResponse(
    {
      message:
        "If an unverified account exists for this email, a new 6-digit verification code has been sent from hello@sujanroy.in.",
    },
    200,
  );
}
