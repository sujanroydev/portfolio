import type { NextRequest } from "next/server";
import {
  authJsonResponse,
  getCanonicalSiteUrl,
  isAuthRateLimited,
} from "@/lib/auth/security";
import {
  getMailDashboardPassword,
  isSameOrigin,
  MAIL_SESSION_COOKIE,
  verifyMailSession,
} from "@/lib/mail-auth";
import {
  deletePortfolioUpdate,
  getAdminUpdatesSnapshot,
  publishPortfolioUpdate,
} from "@/lib/updates/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLISH_RATE_LIMIT = 15;

function isAuthorizedDashboard(request: NextRequest): boolean {
  const expectedPassword = getMailDashboardPassword();
  if (!expectedPassword) return false;
  return verifyMailSession(
    request.cookies.get(MAIL_SESSION_COOKIE)?.value,
    expectedPassword,
  );
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
    );
  }

  const snapshot = await getAdminUpdatesSnapshot();
  return authJsonResponse(snapshot, 200);
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
    );
  }

  if (isAuthRateLimited("admin-publish-update", "owner", PUBLISH_RATE_LIMIT)) {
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

  if (!isAuthorizedDashboard(request)) {
    return authJsonResponse(
      { message: "Your dashboard session has expired. Sign in again." },
      401,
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
