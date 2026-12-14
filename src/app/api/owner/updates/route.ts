import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getCanonicalSiteUrl,
  isAuthRateLimited,
  isSameOrigin,
} from "@/lib/auth/security";
import {
  getCurrentSessionProfile,
  isOwnerProfile,
} from "@/lib/auth/session";
import {
  deletePortfolioUpdate,
  getAdminUpdatesSnapshot,
  publishPortfolioUpdate,
} from "@/lib/updates/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OWNER_PUBLISH_LIMIT = 15;

export async function GET() {
  const { profile } = await getCurrentSessionProfile();
  if (!profile) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }
  if (!isOwnerProfile(profile)) {
    return authJsonResponse(
      { message: "Forbidden: owner role required." },
      403,
    );
  }

  const snapshot = await getAdminUpdatesSnapshot();
  return authJsonResponse(snapshot, 200);
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile } = await getCurrentSessionProfile();
  if (!profile) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }
  if (!isOwnerProfile(profile)) {
    return authJsonResponse(
      { message: "Forbidden: owner role required." },
      403,
    );
  }

  if (isAuthRateLimited("owner-publish-update", profile.id, OWNER_PUBLISH_LIMIT)) {
    return authJsonResponse(
      { message: "Too many updates published recently. Please wait a moment." },
      429,
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid update payload." }, 400);
  }

  const result = await publishPortfolioUpdate({
    payload,
    siteUrl: getCanonicalSiteUrl(request),
  });

  if (!result.ok) {
    return authJsonResponse({ message: result.message }, result.status);
  }

  return authJsonResponse(
    {
      message: "Update published successfully.",
      ...result.data,
    },
    201,
  );
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const { profile } = await getCurrentSessionProfile();
  if (!profile) {
    return authJsonResponse({ message: "Authentication required." }, 401);
  }
  if (!isOwnerProfile(profile)) {
    return authJsonResponse(
      { message: "Forbidden: owner role required." },
      403,
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return authJsonResponse({ message: "Invalid request payload." }, 400);
  }

  const result = await deletePortfolioUpdate(payload);
  if (!result.ok) {
    return authJsonResponse({ message: result.message }, result.status);
  }

  return authJsonResponse({ message: "Update deleted." }, 200);
}
