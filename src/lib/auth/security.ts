import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  getMailClientIp,
  isMailRateLimited,
  isSameOrigin,
} from "@/lib/mail-auth";

export { isSameOrigin };

const AUTH_WINDOW_MS = 15 * 60 * 1000;

export function getAuthClientIp(request: NextRequest): string {
  return getMailClientIp(request);
}

export function isAuthRateLimited(
  action: string,
  identifier: string,
  maximum: number,
  windowMs = AUTH_WINDOW_MS,
): boolean {
  return isMailRateLimited(`auth:${action}:${identifier}`, maximum, windowMs);
}

export function authJsonResponse<T extends Record<string, unknown>>(
  body: T,
  status: number,
): NextResponse<T> {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
      Expires: "0",
      Pragma: "no-cache",
    },
  });
}

export function getCanonicalSiteUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to request-derived origin when NEXT_PUBLIC_SITE_URL is invalid
    }
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();

  if (forwardedHost) {
    const protocol =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : request.nextUrl.protocol.replace(/:$/, "");
    try {
      return new URL(`${protocol}://${forwardedHost}`).origin;
    } catch {
      // Fall through
    }
  }

  return request.nextUrl.origin;
}
