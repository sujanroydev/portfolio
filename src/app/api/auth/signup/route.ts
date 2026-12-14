import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getAuthClientIp,
  getCanonicalSiteUrl,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  evaluatePasswordPolicy,
  getSafeNextPath,
  normalizeEmail,
  sanitizeFullName,
  validateEmail,
  validateFullName,
} from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNUP_IP_LIMIT = 5;
const SIGNUP_EMAIL_LIMIT = 3;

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
  const rawNext = typeof record.next === "string" ? record.next : undefined;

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
      { message: "Too many attempts for this email. Please wait before trying again." },
      429,
    );
  }

  const siteUrl = getCanonicalSiteUrl(request);
  const safeNext = getSafeNextPath(rawNext, "/account");
  const emailRedirectTo = `${siteUrl}/auth/verify?next=${encodeURIComponent(safeNext)}`;

  const { supabase, applyCookies } = client;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
      emailRedirectTo,
    },
  });

  if (error) {
    const normalizedMessage = error.message.toLowerCase();
    if (
      error.code === "user_already_exists" ||
      normalizedMessage.includes("already registered") ||
      normalizedMessage.includes("already exists")
    ) {
      return applyCookies(
        authJsonResponse(
          {
            message:
              "An account with this email already exists. Please sign in or reset your password.",
          },
          409,
        ),
      );
    }

    if (error.status === 429) {
      return applyCookies(
        authJsonResponse(
          { message: "Too many email requests. Please wait a moment and try again." },
          429,
        ),
      );
    }

    return applyCookies(
      authJsonResponse(
        { message: "Could not complete registration. Please check your details and try again." },
        400,
      ),
    );
  }

  // When email confirmation is enabled, Supabase returns an empty identities array
  // for an already-registered confirmed account to prevent duplicate accounts.
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return applyCookies(
      authJsonResponse(
        {
          message:
            "An account with this email already exists. Please sign in or reset your password.",
        },
        409,
      ),
    );
  }

  // Enforce email verification: if a session was issued before verification, revoke it.
  if (data.session && !data.user?.email_confirmed_at) {
    await supabase.auth.signOut({ scope: "local" });
  }

  return applyCookies(
    authJsonResponse(
      {
        message:
          "Account created. Check your inbox for a verification email from hello@sujanroy.in to activate your account.",
        requiresEmailVerification: true,
        email,
      },
      201,
    ),
  );
}
