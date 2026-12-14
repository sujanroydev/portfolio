import type { NextRequest } from "next/server";
import { verifyEmailOtp } from "@/lib/auth/otp";
import {
  authJsonResponse,
  getAuthClientIp,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  AUTH_SESSION_COOKIE,
  createSignedSessionToken,
  getSessionCookieOptions,
} from "@/lib/auth/session";
import {
  getSafeNextPath,
  normalizeEmail,
  validateEmail,
} from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VERIFY_IP_LIMIT = 15;
const VERIFY_EMAIL_LIMIT = 8;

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
  if (isAuthRateLimited("verify-otp-ip", clientIp, VERIFY_IP_LIMIT)) {
    return authJsonResponse(
      { message: "Too many verification attempts. Please wait and try again." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid verification payload." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return authJsonResponse({ message: "Invalid verification payload." }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawEmail = typeof record.email === "string" ? record.email : "";
  const otp = typeof record.otp === "string" ? record.otp.trim() : "";
  const rawNext = typeof record.next === "string" ? record.next : undefined;

  const emailError = validateEmail(rawEmail);
  if (emailError) {
    return authJsonResponse({ message: emailError, field: "email" }, 400);
  }

  const email = normalizeEmail(rawEmail);
  if (isAuthRateLimited("verify-otp-email", email, VERIFY_EMAIL_LIMIT)) {
    return authJsonResponse(
      {
        message:
          "Too many verification attempts for this email. Please wait before trying again.",
      },
      429,
    );
  }

  const otpCheck = await verifyEmailOtp({
    email,
    otp,
    purpose: "signup_verify",
  });

  if (!otpCheck.ok) {
    return authJsonResponse(
      { message: otpCheck.message, field: "otp" },
      otpCheck.status,
    );
  }

  const now = new Date().toISOString();
  const { data: profile, error: updateError } = await admin
    .from("profiles")
    .update({
      email_verified: true,
      last_sign_in_at: now,
      updated_at: now,
    })
    .eq("email", email)
    .select("id, provider, full_name")
    .maybeSingle();

  if (updateError || !profile) {
    return authJsonResponse(
      { message: "No account found for this email address." },
      404,
    );
  }

  await admin.from("notifications").insert({
    user_id: profile.id,
    title: "Email verified",
    message:
      "Your email address is verified and your account is active. You can now manage your profile and follow updates.",
    type: "welcome",
    is_read: false,
  });

  const session = createSignedSessionToken(
    profile.id,
    profile.provider || "email",
  );
  if (!session) {
    return authJsonResponse(
      { message: "Session signing secret is not configured." },
      503,
    );
  }

  const redirectTo = getSafeNextPath(rawNext, "/");
  const response = authJsonResponse(
    {
      message: "Email verified! Signing you in…",
      redirectTo,
    },
    200,
  );
  response.cookies.set(
    AUTH_SESSION_COOKIE,
    session.token,
    getSessionCookieOptions(),
  );
  return response;
}
