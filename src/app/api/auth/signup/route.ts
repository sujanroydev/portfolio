import type { NextRequest } from "next/server";
import { issueAndSendEmailOtp } from "@/lib/auth/otp";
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
  sanitizeFullName,
  validateEmail,
  validateFullName,
} from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNUP_IP_LIMIT = 5;
const SIGNUP_EMAIL_LIMIT = 3;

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
  if (isAuthRateLimited("signup-ip", clientIp, SIGNUP_IP_LIMIT)) {
    return authJsonResponse(
      { message: "Too many sign-up attempts. Please wait and try again." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid registration payload." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return authJsonResponse({ message: "Invalid registration payload." }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawFullName = typeof record.fullName === "string" ? record.fullName : "";
  const rawEmail = typeof record.email === "string" ? record.email : "";
  const password = typeof record.password === "string" ? record.password : "";
  const confirmPassword =
    typeof record.confirmPassword === "string" ? record.confirmPassword : "";

  const fullNameError = validateFullName(rawFullName);
  if (fullNameError) {
    return authJsonResponse({ message: fullNameError, field: "fullName" }, 400);
  }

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

  const fullName = sanitizeFullName(rawFullName);
  const email = normalizeEmail(rawEmail);

  if (isAuthRateLimited("signup-email", email, SIGNUP_EMAIL_LIMIT)) {
    return authJsonResponse(
      {
        message:
          "Too many attempts for this email. Please wait before trying again.",
      },
      429,
    );
  }

  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id, email_verified")
    .eq("email", email)
    .maybeSingle();

  if (lookupError) {
    return authJsonResponse(
      { message: "Could not check account status. Please try again." },
      500,
    );
  }

  if (existing?.email_verified) {
    return authJsonResponse(
      {
        message:
          "An account with this email already exists. Please sign in or reset your password.",
      },
      409,
    );
  }

  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();

  if (existing) {
    const { error: updateError } = await admin
      .from("profiles")
      .update({
        full_name: fullName,
        password_hash: passwordHash,
        provider: "email",
        email_verified: false,
        updated_at: now,
      })
      .eq("id", existing.id);

    if (updateError) {
      return authJsonResponse(
        { message: "Could not complete registration. Please try again." },
        500,
      );
    }
  } else {
    const { error: insertError } = await admin.from("profiles").insert({
      full_name: fullName,
      email,
      password_hash: passwordHash,
      provider: "email",
      role: "user",
      email_verified: false,
      created_at: now,
      updated_at: now,
    });

    if (insertError) {
      return authJsonResponse(
        { message: "Could not complete registration. Please try again." },
        500,
      );
    }
  }

  const otpResult = await issueAndSendEmailOtp({
    email,
    fullName,
    purpose: "signup_verify",
  });

  if (!otpResult.ok) {
    return authJsonResponse(
      { message: otpResult.message },
      otpResult.status,
    );
  }

  return authJsonResponse(
    {
      message:
        "We sent a 6-digit verification code to your email from hello@sujanroy.in. Enter it below to verify your account.",
      requiresOtpVerification: true,
      email,
    },
    201,
  );
}
