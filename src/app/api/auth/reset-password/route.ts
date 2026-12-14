import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getAuthClientIp,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import { evaluatePasswordPolicy } from "@/lib/auth/validation";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESET_IP_LIMIT = 5;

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
  if (isAuthRateLimited("reset-ip", clientIp, RESET_IP_LIMIT)) {
    return authJsonResponse(
      { message: "Too many password reset attempts. Please wait before trying again." },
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
  const password = typeof record.password === "string" ? record.password : "";
  const confirmPassword =
    typeof record.confirmPassword === "string" ? record.confirmPassword : "";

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

  const { supabase, applyCookies } = client;
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return applyCookies(
      authJsonResponse(
        {
          message:
            "Your password reset link has expired or is invalid. Request a new reset link.",
        },
        401,
      ),
    );
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes("same password") || normalized.includes("different")) {
      return applyCookies(
        authJsonResponse(
          { message: "Choose a new password that differs from your current password." },
          400,
        ),
      );
    }

    return applyCookies(
      authJsonResponse(
        { message: "Could not update your password. Request a new reset link and try again." },
        400,
      ),
    );
  }

  return applyCookies(
    authJsonResponse(
      {
        message: "Your password has been updated. You can now continue to your account.",
        redirectTo: "/account",
      },
      200,
    ),
  );
}
