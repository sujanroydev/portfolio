import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOTIF_UPDATE_LIMIT = 30;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  const db =
    sessionVia === "oauth_cookie"
      ? createAdminSupabaseClient()
      : await createServerSupabaseClient();

  if (!db) {
    return authJsonResponse({ notifications: [], unreadCount: 0 }, 200);
  }

  const { data, error } = await db
    .from("notifications")
    .select("id, user_id, title, message, type, is_read, created_at")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(15);

  if (error) {
    return authJsonResponse(
      { message: "Could not load notifications." },
      500,
    );
  }

  const notifications = data ?? [];
  const unreadCount = notifications.filter((item) => !item.is_read).length;

  return authJsonResponse({ notifications, unreadCount }, 200);
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  if (isAuthRateLimited("notifications-update", profile.id, NOTIF_UPDATE_LIMIT)) {
    return authJsonResponse(
      { message: "Too many requests. Please wait a moment." },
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
  const markAllRead = record.markAllRead === true;
  const notificationId =
    typeof record.id === "string" ? record.id.trim() : "";

  if (!markAllRead && !UUID_PATTERN.test(notificationId)) {
    return authJsonResponse(
      { message: "Provide a valid notification ID or markAllRead." },
      400,
    );
  }

  const db =
    sessionVia === "oauth_cookie"
      ? createAdminSupabaseClient()
      : await createServerSupabaseClient();

  if (!db) {
    return authJsonResponse(
      { message: "Notifications service unavailable." },
      503,
    );
  }

  const query = db
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", profile.id);

  const { error } = markAllRead
    ? await query.eq("is_read", false)
    : await query.eq("id", notificationId);

  if (error) {
    return authJsonResponse(
      { message: "Could not update notifications." },
      500,
    );
  }

  return authJsonResponse({ success: true }, 200);
}
