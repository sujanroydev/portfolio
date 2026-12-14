import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getAuthClientIp,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  getSafeNextPath,
  normalizeEmail,
  PASSWORD_MAX_LENGTH,
  validateEmail,
} from "@/lib/auth/validation";
import {
  createRouteSupabaseClient,
  isUserEmailVerified,
} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNIN_IP_LIMIT = 10;
const SIGNIN_ACCOUNT_LIMIT = 6;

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

  const { supabase, applyCookies } = client;
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    const normalizedMessage = error.message.toLowerCase();
    if (
      error.code === "email_not_confirmed" ||
      normalizedMessage.includes("email not confirmed")
    ) {
      return applyCookies(
        authJsonResponse(
          {
            code: "EMAIL_NOT_VERIFIED",
            email,
            message:
              "Your email address is not verified yet. Check your inbox or resend the verification email.",
          },
          403,
        ),
      );
    }

    if (error.status === 429) {
      return applyCookies(
        authJsonResponse(
          { message: "Too many sign-in attempts. Please wait before trying again." },
          429,
        ),
      );
    }

    return applyCookies(
      authJsonResponse({ message: "Invalid email or password." }, 401),
    );
  }

  if (!data.user || !isUserEmailVerified(data.user)) {
    await supabase.auth.signOut({ scope: "local" });
    return applyCookies(
      authJsonResponse(
        {
          code: "EMAIL_NOT_VERIFIED",
          email,
          message:
            "Your email address is not verified yet. Check your inbox or resend the verification email.",
        },
        403,
      ),
    );
  }

  const redirectTo = getSafeNextPath(rawNext, "/account");
  return applyCookies(
    authJsonResponse(
      {
        message: "Signed in successfully.",
        redirectTo,
      },
      200,
    ),
  );
}
