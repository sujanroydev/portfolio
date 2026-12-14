import type { NextRequest } from "next/server";
import { authJsonResponse, isSameOrigin } from "@/lib/auth/security";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";
import { createRouteSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return authJsonResponse({ message: "This request is not allowed." }, 403);
  }

  const client = createRouteSupabaseClient(request);
  if (!client) {
    return authJsonResponse(
      { message: "Signed out.", redirectTo: "/signin" },
      200,
    );
  }

  const { supabase, applyCookies } = client;
  await supabase.auth.signOut({ scope: "local" });

  const response = applyCookies(
    authJsonResponse(
      { message: "Signed out successfully.", redirectTo: "/signin" },
      200,
    ),
  );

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
