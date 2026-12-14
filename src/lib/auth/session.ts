import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createServerSupabaseClient,
  isUserEmailVerified,
} from "@/lib/supabase/server";
import type { Profile } from "@/types/auth";

export const AUTH_SESSION_COOKIE = "portfolio_auth_session";
export const OAUTH_STATE_COOKIE = "portfolio_google_oauth";
export const AUTH_SESSION_DURATION = 60 * 60 * 24 * 7; // 7 days
export const OAUTH_STATE_DURATION = 60 * 10; // 10 minutes

export interface VerifiedSession {
  userId: string;
  provider: string;
  via: "oauth_cookie" | "supabase_auth";
}

interface SessionPayload {
  sub: string;
  provider: string;
  iat: number;
  exp: number;
}

interface OAuthStatePayload {
  state: string;
  verifier: string;
  next: string;
  exp: number;
}

export function getAuthSessionSecret(): Buffer | null {
  if (typeof window !== "undefined") {
    throw new Error("AUTH_SESSION_SECRET must never be accessed in the browser.");
  }

  const explicit = process.env.AUTH_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 24) {
    return createHmac("sha256", explicit)
      .update("portfolio-auth-session-v1")
      .digest();
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey && serviceKey.length >= 24) {
    return createHmac("sha256", serviceKey)
      .update("portfolio-auth-session-fallback-v1")
      .digest();
  }

  const googleSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (googleSecret && googleSecret.length >= 16) {
    return createHmac("sha256", googleSecret)
      .update("portfolio-auth-session-oauth-v1")
      .digest();
  }

  return null;
}

function signPayload(encodedPayload: string, key: Buffer): string {
  return createHmac("sha256", key).update(encodedPayload).digest("base64url");
}

function verifyToken<T>(token: string | undefined, key: Buffer | null): T | null {
  if (!token || !key) return null;

  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0 || dotIndex === token.length - 1) return null;

  const encodedPayload = token.slice(0, dotIndex);
  const signature = token.slice(dotIndex + 1);
  if (!encodedPayload || !signature) return null;

  const expectedSig = signPayload(encodedPayload, key);
  const receivedBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    receivedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(receivedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as T & { exp?: unknown };
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createSignedSessionToken(
  userId: string,
  provider: string,
): { token: string; expiresAt: number } | null {
  const key = getAuthSessionSecret();
  if (!key) return null;

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + AUTH_SESSION_DURATION;
  const payload: SessionPayload = {
    sub: userId,
    provider,
    iat: now,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return {
    token: `${encoded}.${signPayload(encoded, key)}`,
    expiresAt,
  };
}

export function verifySignedSessionToken(
  token: string | undefined,
): VerifiedSession | null {
  const key = getAuthSessionSecret();
  const payload = verifyToken<SessionPayload>(token, key);
  if (
    !payload ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    typeof payload.provider !== "string"
  ) {
    return null;
  }

  return {
    userId: payload.sub,
    provider: payload.provider,
    via: "oauth_cookie",
  };
}

export function createSignedOAuthState(
  state: string,
  verifier: string,
  next: string,
): string | null {
  const key = getAuthSessionSecret();
  if (!key) return null;

  const payload: OAuthStatePayload = {
    state,
    verifier,
    next,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_DURATION,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${encoded}.${signPayload(encoded, key)}`;
}

export function verifySignedOAuthState(
  token: string | undefined,
): OAuthStatePayload | null {
  const key = getAuthSessionSecret();
  const payload = verifyToken<OAuthStatePayload>(token, key);
  if (
    !payload ||
    typeof payload.state !== "string" ||
    typeof payload.verifier !== "string" ||
    typeof payload.next !== "string"
  ) {
    return null;
  }
  return payload;
}

export function getSessionCookieOptions(maxAge = AUTH_SESSION_DURATION) {
  return {
    ...AUTH_COOKIE_OPTIONS,
    maxAge,
  };
}

export function verifySessionFromRequest(
  request: NextRequest,
): VerifiedSession | null {
  const token = request.cookies.get(AUTH_SESSION_COOKIE)?.value;
  return verifySignedSessionToken(token);
}

export async function getSessionDbClient(
  sessionVia: "oauth_cookie" | "supabase_auth",
) {
  if (sessionVia === "oauth_cookie") {
    return createAdminSupabaseClient();
  }
  return await createServerSupabaseClient();
}

export function isOwnerProfile(profile: Profile | null | undefined): boolean {
  return profile?.role === "owner";
}

export async function getCurrentSessionProfile(): Promise<{
  configured: boolean;
  profile: Profile | null;
  unreadNotifications: number;
  sessionVia: "oauth_cookie" | "supabase_auth" | null;
}> {
  const configured = isSupabaseConfigured();
  const cookieStore = await cookies();
  const oauthToken = cookieStore.get(AUTH_SESSION_COOKIE)?.value;
  const verifiedOAuth = verifySignedSessionToken(oauthToken);

  if (verifiedOAuth) {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      return {
        configured,
        profile: null,
        unreadNotifications: 0,
        sessionVia: null,
      };
    }

    const { data: profile } = await admin
      .from("profiles")
      .select(
        "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
      )
      .eq("id", verifiedOAuth.userId)
      .maybeSingle();

    if (!profile) {
      return {
        configured,
        profile: null,
        unreadNotifications: 0,
        sessionVia: null,
      };
    }

    const { count } = await admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("is_read", false);

    return {
      configured,
      profile,
      unreadNotifications: count ?? 0,
      sessionVia: "oauth_cookie",
    };
  }

  // Fast exit for unauthenticated visitors with no Supabase auth cookies.
  const hasSupabaseCookie = cookieStore
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasSupabaseCookie || !configured) {
    return {
      configured,
      profile: null,
      unreadNotifications: 0,
      sessionVia: null,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      profile: null,
      unreadNotifications: 0,
      sessionVia: null,
    };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !isUserEmailVerified(user)) {
    return {
      configured,
      profile: null,
      unreadNotifications: 0,
      sessionVia: null,
    };
  }

  const { data: dbProfile } = await supabase
    .from("profiles")
    .select(
      "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
    )
    .eq("id", user.id)
    .maybeSingle();

  const metadataName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : null;
  const metadataAvatar =
    typeof user.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user.user_metadata?.picture === "string"
        ? user.user_metadata.picture
        : null;
  const authProvider =
    typeof user.app_metadata?.provider === "string"
      ? user.app_metadata.provider
      : "email";

  const profile: Profile = dbProfile ?? {
    id: user.id,
    full_name: metadataName,
    email: user.email ?? null,
    avatar_url: metadataAvatar,
    provider: authProvider,
    role: "user",
    email_verified: true,
    created_at: user.created_at,
    updated_at: user.updated_at ?? user.created_at,
  };

  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("is_read", false);

  return {
    configured,
    profile,
    unreadNotifications: count ?? 0,
    sessionVia: "supabase_auth",
  };
}
