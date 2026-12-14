import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import {
  sanitizeFullName,
  validateAvatarUrl,
  validateFullName,
} from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_UPDATE_LIMIT = 15;

export async function GET() {
  const { profile } = await getCurrentSessionProfile();
  if (!profile) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  return authJsonResponse({ profile }, 200);
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  if (isAuthRateLimited("profile-update", profile.id, PROFILE_UPDATE_LIMIT)) {
    return authJsonResponse(
      { message: "Too many profile updates. Please wait before trying again." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid profile payload." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return authJsonResponse({ message: "Invalid profile payload." }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawFullName = typeof record.fullName === "string" ? record.fullName : "";
  const rawAvatarUrl =
    typeof record.avatarUrl === "string" ? record.avatarUrl : "";

  const fullNameError = validateFullName(rawFullName);
  if (fullNameError) {
    return authJsonResponse(
      { message: fullNameError, field: "fullName" },
      400,
    );
  }

  const avatarValidation = validateAvatarUrl(rawAvatarUrl);
  if (avatarValidation.error) {
    return authJsonResponse(
      { message: avatarValidation.error, field: "avatarUrl" },
      400,
    );
  }

  const fullName = sanitizeFullName(rawFullName);
  const avatarUrl = avatarValidation.value;
  const updatedAt = new Date().toISOString();

  if (sessionVia === "oauth_cookie") {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      return authJsonResponse(
        { message: "Database is not configured." },
        503,
      );
    }

    const { data: updatedProfile, error: updateError } = await admin
      .from("profiles")
      .update({
        full_name: fullName,
        avatar_url: avatarUrl,
        updated_at: updatedAt,
      })
      .eq("id", profile.id)
      .select(
        "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
      )
      .single();

    if (updateError || !updatedProfile) {
      return authJsonResponse(
        { message: "Could not save profile changes. Please try again." },
        500,
      );
    }

    return authJsonResponse(
      {
        message: "Profile updated successfully.",
        profile: updatedProfile,
      },
      200,
    );
  }

  const client = createRouteSupabaseClient(request);
  if (!client) {
    return authJsonResponse(
      { message: "Authentication is not configured yet." },
      503,
    );
  }

  const { supabase, applyCookies } = client;
  const { data: updatedProfile, error: updateError } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      avatar_url: avatarUrl,
      updated_at: updatedAt,
    })
    .eq("id", profile.id)
    .select(
      "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
    )
    .single();

  if (updateError || !updatedProfile) {
    return applyCookies(
      authJsonResponse(
        { message: "Could not save profile changes. Please try again." },
        500,
      ),
    );
  }

  await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      avatar_url: avatarUrl,
    },
  });

  return applyCookies(
    authJsonResponse(
      {
        message: "Profile updated successfully.",
        profile: updatedProfile,
      },
      200,
    ),
  );
}
