import type { NextRequest } from "next/server";
import { verifyPassword } from "@/lib/auth/password";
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
  PASSWORD_MAX_LENGTH,
  validateEmail,
} from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNIN_IP_LIMIT = 10;
const SIGNIN_ACCOUNT_LIMIT = 6;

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
  if (isAuthRateLimited("signin-ip", clientIp, SIGNIN_IP_LIMIT)) {
    return authJsonResponse(
      { message: "Too many sign-in attempts. Please wait before trying again." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid sign-in payload." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return authJsonResponse({ message: "Invalid sign-in payload." }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawEmail = typeof record.email === "string" ? record.email : "";
  const password = typeof record.password === "string" ? record.password : "";
  const rawNext = typeof record.next === "string" ? record.next : undefined;

  const emailError = validateEmail(rawEmail);
  if (emailError) {
    return authJsonResponse({ message: emailError, field: "email" }, 400);
  }

  if (!password || password.length > PASSWORD_MAX_LENGTH) {
    return authJsonResponse(
      { message: "Password is required.", field: "password" },
      400,
    );
  }

  const email = normalizeEmail(rawEmail);
  if (
    isAuthRateLimited(
      "signin-account",
      `${clientIp}:${email}`,
      SIGNIN_ACCOUNT_LIMIT,
    )
  ) {
    return authJsonResponse(
      { message: "Too many sign-in attempts. Please wait before trying again." },
      429,
    );
  }

  const { data: profile, error: lookupError } = await admin
    .from("profiles")
    .select("id, email, password_hash, email_verified, provider")
    .eq("email", email)
    .maybeSingle();

  if (lookupError) {
    return authJsonResponse(
      { message: "Could not reach authentication database." },
      500,
    );
  }

  const passwordValid = verifyPassword(password, profile?.password_hash);
  if (!profile || !passwordValid) {
    return authJsonResponse({ message: "Invalid email or password." }, 401);
  }

  if (!profile.email_verified) {
    return authJsonResponse(
      {
        code: "EMAIL_NOT_VERIFIED",
        email,
        message:
          "Your email address is not verified yet. Enter the 6-digit verification code or resend a new code.",
      },
      403,
    );
  }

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

  const now = new Date().toISOString();
  await admin
    .from("profiles")
    .update({ last_sign_in_at: now, updated_at: now })
    .eq("id", profile.id);

  const redirectTo = getSafeNextPath(rawNext, "/");
  const response = authJsonResponse(
    {
      message: "Signed in successfully.",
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
