import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabasePublicConfig } from "./config";
import { AUTH_COOKIE_OPTIONS, buildAuthCookieOptions } from "./cookies";

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

/**
 * Creates a request-scoped Supabase server client for Server Components
 * and Server Actions using Next.js cookies().
 */
export async function createServerSupabaseClient() {
  const config = getSupabasePublicConfig();
  if (!config) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(config.url, config.anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, buildAuthCookieOptions(options));
          }
        } catch {
          // Server Components cannot mutate cookies directly during render;
          // src/proxy.ts refreshes and persists session cookies before render.
        }
      },
    },
  });
}

/**
 * Creates a Supabase client for Route Handlers that records cookie updates
 * and cache headers so they can be applied to any NextResponse (JSON or redirect).
 */
export function createRouteSupabaseClient(request: NextRequest) {
  const config = getSupabasePublicConfig();
  if (!config) {
    return null;
  }

  const pendingCookies = new Map<string, PendingCookie>();
  const pendingHeaders: Record<string, string> = {};

  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          pendingCookies.set(name, {
            name,
            value,
            options: buildAuthCookieOptions(options),
          });
        }
        Object.assign(pendingHeaders, headers);
      },
    },
  });

  function applyCookies(response: NextResponse): NextResponse {
    for (const { name, value, options } of pendingCookies.values()) {
      response.cookies.set(name, value, options);
    }
    for (const [key, value] of Object.entries(pendingHeaders)) {
      response.headers.set(key, value);
    }
    return response;
  }

  return { supabase, applyCookies };
}

/**
 * Verifies the active user via Supabase Auth (getUser), never trusting
 * unverified session payloads.
 */
export async function getServerAuthenticatedUser(): Promise<{
  configured: boolean;
  user: User | null;
}> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { configured: false, user: null };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { configured: true, user: null };
  }

  return { configured: true, user };
}

/**
 * Checks whether a Supabase user has completed email verification or
 * signed in through a trusted OAuth identity provider.
 */
export function isUserEmailVerified(user: User): boolean {
  if (user.email_confirmed_at || user.confirmed_at) {
    return true;
  }

  const provider =
    typeof user.app_metadata?.provider === "string"
      ? user.app_metadata.provider
      : "";
  return provider !== "" && provider !== "email";
}
