import type { NextRequest } from "next/server";
import { authJsonResponse, isSameOrigin } from "@/lib/auth/security";
import { AUTH_SESSION_COOKIE, OAUTH_STATE_COOKIE } from "@/lib/auth/session";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const client = createRouteSupabaseClient(request);
  if (client) {
    await client.supabase.auth.signOut({ scope: "local" });
  }

  const baseResponse = authJsonResponse(
    { message: "Signed out successfully.", redirectTo: "/" },
    200,
  );
  const response = client ? client.applyCookies(baseResponse) : baseResponse;

  response.cookies.set(AUTH_SESSION_COOKIE, "", {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  });
  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  });

  // Defensively clear any remaining Supabase auth cookies.
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      response.cookies.set(cookie.name, "", {
        ...AUTH_COOKIE_OPTIONS,
        maxAge: 0,
      });
    }
  }

  return response;
}
