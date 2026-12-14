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
import {
  isWebPushConfigured,
  validatePushSubscriptionInput,
} from "@/lib/push/web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUSH_SUB_LIMIT = 20;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  if (!isWebPushConfigured()) {
    return authJsonResponse(
      { message: "Web push notifications are not configured on this server." },
      503,
    );
  }

  const { profile, sessionVia } = await getCurrentSessionProfile();
  if (!profile || !sessionVia) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }

  if (isAuthRateLimited("push-subscribe", profile.id, PUSH_SUB_LIMIT)) {
    return authJsonResponse(
      { message: "Too many requests. Please wait a moment." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid subscription payload." }, 400);
  }

  const { subscription, error } = validatePushSubscriptionInput(body);
  if (error || !subscription) {
    return authJsonResponse(
      { message: error ?? "Invalid push subscription." },
      400,
    );
  }

  const db = await getSessionDbClient(sessionVia);
  if (!db) {
    return authJsonResponse(
      { message: "Database is not configured." },
      503,
    );
  }

  const now = new Date().toISOString();
  const userAgent = request.headers.get("user-agent")?.slice(0, 200) ?? null;

  const { error: upsertError } = await db.from("push_subscriptions").upsert(
    {
      user_id: profile.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
      user_agent: userAgent,
      updated_at: now,
    },
    { onConflict: "endpoint" },
  );

  if (upsertError) {
    return authJsonResponse(
      { message: "Could not save push subscription." },
      500,
    );
  }

  await db
    .from("followers")
    .upsert(
      {
        user_id: profile.id,
        push_enabled: true,
        updated_at: now,
      },
      { onConflict: "user_id" },
    );

  return authJsonResponse(
    { message: "Browser push notifications enabled." },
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

  let endpoint = "";
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "endpoint" in body &&
      typeof body.endpoint === "string"
    ) {
      endpoint = body.endpoint.trim();
    }
  } catch {
    // Allow empty body to remove all subscriptions for this user
  }

  const query = db
    .from("push_subscriptions")
    .delete()
    .eq("user_id", profile.id);

  const { error } = endpoint
    ? await query.eq("endpoint", endpoint)
    : await query;

  if (error) {
    return authJsonResponse(
      { message: "Could not remove push subscription." },
      500,
    );
  }

  return authJsonResponse(
    { message: "Push notifications removed for this browser." },
    200,
  );
}
