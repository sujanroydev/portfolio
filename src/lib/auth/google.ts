import { createHash, randomBytes } from "node:crypto";
import { normalizeEmail, sanitizeFullName, validateAvatarUrl } from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { Profile } from "@/types/auth";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  if (typeof window !== "undefined") {
    throw new Error("Google OAuth credentials must never be accessed in the browser.");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  return { clientId, clientSecret };
}

export function generatePkcePair(): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  return { state, codeVerifier, codeChallenge };
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ accessToken: string } | null> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data: unknown = await response.json();
  if (
    typeof data !== "object" ||
    data === null ||
    !("access_token" in data) ||
    typeof data.access_token !== "string" ||
    !data.access_token
  ) {
    return null;
  }

  return { accessToken: data.access_token };
}

export async function fetchGoogleUserInfo(
  accessToken: string,
): Promise<GoogleUserInfo | null> {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const record = data as Record<string, unknown>;
  const sub = typeof record.sub === "string" ? record.sub.trim() : "";
  const rawEmail = typeof record.email === "string" ? record.email : "";
  const email = normalizeEmail(rawEmail);
  const emailVerified = record.email_verified === true;
  const rawName = typeof record.name === "string" ? sanitizeFullName(record.name) : "";
  const rawPicture = typeof record.picture === "string" ? record.picture : "";
  const pictureCheck = validateAvatarUrl(rawPicture);

  if (!sub || !email) {
    return null;
  }

  return {
    sub,
    email,
    emailVerified,
    name: rawName || null,
    picture: pictureCheck.value,
  };
}

export async function upsertGoogleProfileInSupabase(
  googleUser: GoogleUserInfo,
): Promise<Profile | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return null;
  }

  const now = new Date().toISOString();

  // Check by google_id first, then by email to link existing accounts cleanly.
  const { data: byGoogleId } = await admin
    .from("profiles")
    .select(
      "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
    )
    .eq("google_id", googleUser.sub)
    .maybeSingle();

  let existing = byGoogleId;
  if (!existing) {
    const { data: byEmail } = await admin
      .from("profiles")
      .select(
        "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
      )
      .eq("email", googleUser.email)
      .maybeSingle();
    existing = byEmail;
  }

  if (existing) {
    const { data: updated, error } = await admin
      .from("profiles")
      .update({
        google_id: googleUser.sub,
        email: googleUser.email,
        full_name: existing.full_name || googleUser.name,
        avatar_url: existing.avatar_url || googleUser.picture,
        provider: "google",
        email_verified: Boolean(existing.email_verified || googleUser.emailVerified),
        last_sign_in_at: now,
        updated_at: now,
      })
      .eq("id", existing.id)
      .select(
        "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
      )
      .single();

    if (error || !updated) {
      return null;
    }

    return updated;
  }

  const { data: created, error } = await admin
    .from("profiles")
    .insert({
      google_id: googleUser.sub,
      full_name: googleUser.name,
      email: googleUser.email,
      avatar_url: googleUser.picture,
      provider: "google",
      email_verified: googleUser.emailVerified,
      last_sign_in_at: now,
      created_at: now,
      updated_at: now,
    })
    .select(
      "id, google_id, full_name, email, avatar_url, provider, role, email_verified, last_sign_in_at, created_at, updated_at",
    )
    .single();

  if (error || !created) {
    return null;
  }

  // Create a welcome notification for newly registered Google users.
  await admin.from("notifications").insert({
    user_id: created.id,
    title: "Welcome to Sujan's Portfolio",
    message:
      "Your Google profile has been saved. You can manage your account details anytime.",
    type: "welcome",
    is_read: false,
  });

  return created;
}
