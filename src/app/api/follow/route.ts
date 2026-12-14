import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  getCurrentSessionProfile,
  getSessionDbClient,
} from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOLLOW_RATE_LIMIT = 20;

export async function GET() {
  const { profile, sessionVia } = await getCurrentSessionProfile();
  const admin = createAdminSupabaseClient();

  let followerCount = 0;
  if (admin) {
    const { count } = await admin
      .from("followers")
      .select("user_id", { count: "exact", head: true });
    followerCount = count ?? 0;
  }

  if (!profile || !sessionVia) {
    return authJsonResponse(
      {
        authenticated: false,
        following: false,
        emailEnabled: true,
        pushEnabled: true,
        hasPushSubscription: false,
        followerCount,
      },
      200,
    );
  }

  const db = await getSessionDbClient(sessionVia);
  if (!db) {
    return authJsonResponse(
      {
        authenticated: true,
        following: false,
        emailEnabled: true,
        pushEnabled: true,
        hasPushSubscription: false,
        followerCount,
      },
      200,
    );
  }

  const [{ data: followRow }, { count: pushCount }] = await Promise.all([
    db
      .from("followers")
      .select("user_id, email_enabled, push_enabled")
      .eq("user_id", profile.id)
      .maybeSingle(),
    db
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id),
  ]);

  return authJsonResponse(
    {
      authenticated: true,
      following: Boolean(followRow),
      emailEnabled: followRow ? Boolean(followRow.email_enabled) : true,
      pushEnabled: followRow ? Boolean(followRow.push_enabled) : true,
      hasPushSubscription: (pushCount ?? 0) > 0,
      followerCount,
    },
    200,
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Sign in to follow updates." }, 401);
  }

  if (isAuthRateLimited("follow-update", profile.id, FOLLOW_RATE_LIMIT)) {
    return authJsonResponse(
      { message: "Too many requests. Please wait a moment." },
      429,
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed === "object" && parsed !== null) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    // Allow empty JSON body to simply follow with defaults
  }

  const db = await getSessionDbClient(sessionVia);
  if (!db) {
    return authJsonResponse(
      { message: "Database is not configured." },
      503,
    );
  }

  const { data: existing } = await db
    .from("followers")
    .select("user_id, email_enabled, push_enabled")
    .eq("user_id", profile.id)
    .maybeSingle();

  const emailEnabled =
    typeof body.emailEnabled === "boolean"
      ? body.emailEnabled
      : existing
        ? Boolean(existing.email_enabled)
        : true;
  const pushEnabled =
    typeof body.pushEnabled === "boolean"
      ? body.pushEnabled
      : existing
        ? Boolean(existing.push_enabled)
        : true;

  const now = new Date().toISOString();
  const { error } = await db.from("followers").upsert(
    {
      user_id: profile.id,
      email_enabled: emailEnabled,
      push_enabled: pushEnabled,
      updated_at: now,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    return authJsonResponse(
      { message: "Could not update follow preferences." },
      500,
    );
  }

  if (!existing) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      await admin.from("notifications").insert({
        user_id: profile.id,
        title: "You are now following Sujan",
        message:
          "You will receive updates according to your email and push preferences.",
        type: "info",
        is_read: false,
      });
    }
  }

  return authJsonResponse(
    {
      following: true,
      emailEnabled,
      pushEnabled,
      message: existing
        ? "Notification preferences updated."
        : "You are now following Sujan for updates.",
    },
    200,
  );
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  const db = await getSessionDbClient(sessionVia);
  if (!db) {
    return authJsonResponse(
      { message: "Database is not configured." },
      503,
    );
  }

  const { error } = await db
    .from("followers")
    .delete()
    .eq("user_id", profile.id);

  if (error) {
    return authJsonResponse({ message: "Could not unfollow right now." }, 500);
  }

  return authJsonResponse(
    {
      following: false,
      message: "Unfollowed updates.",
    },
    200,
  );
}
