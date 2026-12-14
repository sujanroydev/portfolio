import type { NextRequest } from "next/server";
import { verifyEmailOtp } from "@/lib/auth/otp";
import { hashPassword } from "@/lib/auth/password";
import {
  authJsonResponse,
  getAuthClientIp,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  evaluatePasswordPolicy,
  normalizeEmail,
  validateEmail,
} from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESET_IP_LIMIT = 5;
const RESET_EMAIL_LIMIT = 5;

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
  if (isAuthRateLimited("reset-ip", clientIp, RESET_IP_LIMIT)) {
    return authJsonResponse(
      {
        message:
          "Too many password reset attempts. Please wait before trying again.",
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
  const otp = typeof record.otp === "string" ? record.otp.trim() : "";
  const password = typeof record.password === "string" ? record.password : "";
  const confirmPassword =
    typeof record.confirmPassword === "string" ? record.confirmPassword : "";

  const emailError = validateEmail(rawEmail);
  if (emailError) {
    return authJsonResponse({ message: emailError, field: "email" }, 400);
  }

  const policy = evaluatePasswordPolicy(password);
  if (!policy.valid) {
    return authJsonResponse(
      { message: policy.error ?? "Invalid password.", field: "password" },
      400,
    );
  }

  if (password !== confirmPassword) {
    return authJsonResponse(
      { message: "Passwords do not match.", field: "confirmPassword" },
      400,
    );
  }

  const email = normalizeEmail(rawEmail);
  if (isAuthRateLimited("reset-email", email, RESET_EMAIL_LIMIT)) {
    return authJsonResponse(
      {
        message:
          "Too many password reset attempts for this email. Please wait before trying again.",
      },
      429,
    );
  }

  const otpCheck = await verifyEmailOtp({
    email,
    otp,
    purpose: "password_reset",
  });

  if (!otpCheck.ok) {
    return authJsonResponse(
      { message: otpCheck.message, field: "otp" },
      otpCheck.status,
    );
  }

  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await admin
    .from("profiles")
    .update({
      password_hash: passwordHash,
      email_verified: true,
      updated_at: now,
    })
    .eq("email", email)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return authJsonResponse(
      { message: "No account found for this email address." },
      404,
    );
  }

  return authJsonResponse(
    {
      message: "Your password has been updated. You can now sign in.",
      redirectTo: "/signin",
    },
    200,
  );
}
