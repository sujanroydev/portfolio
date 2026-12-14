import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  sanitizeFullName,
  validateAvatarUrl,
  validateFullName,
} from "@/lib/auth/validation";
import {
  createRouteSupabaseClient,
  isUserEmailVerified,
} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_UPDATE_LIMIT = 15;

export async function GET(request: NextRequest) {
  const client = createRouteSupabaseClient(request);
  if (!client) {
    return authJsonResponse(
      { message: "Authentication is not configured yet." },
      503,
    );
  }

  const { supabase, applyCookies } = client;
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !isUserEmailVerified(user)) {
    return applyCookies(
      authJsonResponse({ message: "Authentication required." }, 401),
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, email, avatar_url, provider, created_at, updated_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return applyCookies(
      authJsonResponse({ message: "Could not load your profile." }, 500),
    );
  }

  return applyCookies(authJsonResponse({ profile }, 200));
}

export async function PATCH(request: NextRequest) {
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

  const { supabase, applyCookies } = client;
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !isUserEmailVerified(user)) {
    return applyCookies(
      authJsonResponse({ message: "Authentication required." }, 401),
    );
  }

  if (isAuthRateLimited("profile-update", user.id, PROFILE_UPDATE_LIMIT)) {
    return applyCookies(
      authJsonResponse(
        { message: "Too many profile updates. Please wait before trying again." },
        429,
      ),
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return applyCookies(
      authJsonResponse({ message: "Invalid profile payload." }, 400),
    );
  }

  if (typeof body !== "object" || body === null) {
    return applyCookies(
      authJsonResponse({ message: "Invalid profile payload." }, 400),
    );
  }

  const record = body as Record<string, unknown>;
  const rawFullName = typeof record.fullName === "string" ? record.fullName : "";
  const rawAvatarUrl =
    typeof record.avatarUrl === "string" ? record.avatarUrl : "";

  const fullNameError = validateFullName(rawFullName);
  if (fullNameError) {
    return applyCookies(
      authJsonResponse({ message: fullNameError, field: "fullName" }, 400),
    );
  }

  const avatarValidation = validateAvatarUrl(rawAvatarUrl);
  if (avatarValidation.error) {
    return applyCookies(
      authJsonResponse(
        { message: avatarValidation.error, field: "avatarUrl" },
        400,
      ),
    );
  }

  const fullName = sanitizeFullName(rawFullName);
  const avatarUrl = avatarValidation.value;
  const updatedAt = new Date().toISOString();

  // Only allow updating full_name, avatar_url, and updated_at for the authenticated user's own row.
  const { data: updatedProfile, error: updateError } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      avatar_url: avatarUrl,
      updated_at: updatedAt,
    })
    .eq("id", user.id)
    .select("id, full_name, email, avatar_url, provider, created_at, updated_at")
    .single();

  if (updateError || !updatedProfile) {
    return applyCookies(
      authJsonResponse(
        { message: "Could not save profile changes. Please try again." },
        500,
      ),
    );
  }

  // Keep Supabase auth user metadata synchronized with profile changes.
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
