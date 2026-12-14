import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { getAuthSessionSecret } from "@/lib/auth/session";
import { normalizeEmail } from "@/lib/auth/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getResendSender } from "@/lib/updates/service";

export type OtpPurpose = "signup_verify" | "password_reset";

export const OTP_LENGTH = 6;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;

export function isValidOtpFormat(otp: string): boolean {
  return /^\d{6}$/.test(otp.trim());
}

function hashOtp(
  email: string,
  otp: string,
  purpose: OtpPurpose,
  secret: Buffer,
): string {
  return createHmac("sha256", secret)
    .update(`otp:${purpose}:${email}:${otp}`)
    .digest("hex");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function issueAndSendEmailOtp(params: {
  email: string;
  fullName?: string | null;
  purpose: OtpPurpose;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const admin = createAdminSupabaseClient();
  const secret = getAuthSessionSecret();
  const resendConfig = getResendSender();

  if (!admin || !secret || !resendConfig) {
    return {
      ok: false,
      status: 503,
      message:
        "Email OTP service is not fully configured (requires Supabase DB, AUTH_SESSION_SECRET, and Resend).",
    };
  }

  const email = normalizeEmail(params.email);
  const otp = randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, "0");
  const otpHash = hashOtp(email, otp, params.purpose, secret);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + OTP_TTL_MINUTES * 60 * 1000,
  ).toISOString();

  // Invalidate any previous unconsumed OTPs for this email & purpose.
  await admin
    .from("email_otps")
    .update({ consumed_at: now.toISOString() })
    .eq("email", email)
    .eq("purpose", params.purpose)
    .is("consumed_at", null);

  const { error: insertError } = await admin.from("email_otps").insert({
    email,
    purpose: params.purpose,
    otp_hash: otpHash,
    attempts: 0,
    max_attempts: OTP_MAX_ATTEMPTS,
    expires_at: expiresAt,
    created_at: now.toISOString(),
  });

  if (insertError) {
    return {
      ok: false,
      status: 500,
      message: "Could not generate verification code. Please try again.",
    };
  }

  const isReset = params.purpose === "password_reset";
  const subject = isReset
    ? `Your password reset code: ${otp}`
    : `Your email verification code: ${otp}`;
  const heading = isReset ? "Password reset code" : "Verify your email address";
  const intro = isReset
    ? "Use the 6-digit code below to reset your password."
    : "Use the 6-digit verification code below to activate your account.";
  const greeting = params.fullName
    ? `Hi ${escapeHtml(params.fullName)},`
    : "Hi there,";

  try {
    const resend = new Resend(resendConfig.apiKey);
    const { error: sendError } = await resend.emails.send({
      from: resendConfig.from,
      to: [email],
      subject,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:540px;margin:0 auto;padding:28px 24px;background:#ffffff;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#0f766e;">Security Code</p>
          <h1 style="margin:0 0 12px;font-size:22px;font-weight:600;line-height:1.3;">${heading}</h1>
          <p style="margin:0 0 12px;font-size:14px;color:#475569;">${greeting}</p>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#334155;">${intro}</p>
          <div style="margin:0 0 22px;padding:16px 20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;text-align:center;">
            <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.28em;color:#0f766e;">${otp}</span>
          </div>
          <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
            This code expires in ${OTP_TTL_MINUTES} minutes. If you didn&apos;t request this, you can safely ignore this email.
          </p>
        </div>
      `,
      text: `${heading}\n\n${intro}\n\nYour code: ${otp}\n\nThis code expires in ${OTP_TTL_MINUTES} minutes.`,
    });

    if (sendError) {
      return {
        ok: false,
        status: 502,
        message: "Could not send verification email right now. Try again.",
      };
    }
  } catch {
    return {
      ok: false,
      status: 502,
      message: "Could not send verification email right now. Try again.",
    };
  }

  return { ok: true };
}

export async function verifyEmailOtp(params: {
  email: string;
  otp: string;
  purpose: OtpPurpose;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const admin = createAdminSupabaseClient();
  const secret = getAuthSessionSecret();

  if (!admin || !secret) {
    return {
      ok: false,
      status: 503,
      message: "Authentication database is not configured.",
    };
  }

  const email = normalizeEmail(params.email);
  const otp = params.otp.trim();

  if (!isValidOtpFormat(otp)) {
    return {
      ok: false,
      status: 400,
      message: "Enter the 6-digit verification code.",
    };
  }

  const { data: row, error } = await admin
    .from("email_otps")
    .select("id, otp_hash, attempts, max_attempts, expires_at")
    .eq("email", email)
    .eq("purpose", params.purpose)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !row) {
    return {
      ok: false,
      status: 400,
      message: "Verification code is invalid or expired. Request a new code.",
    };
  }

  const now = new Date();
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    await admin
      .from("email_otps")
      .update({ consumed_at: now.toISOString() })
      .eq("id", row.id);
    return {
      ok: false,
      status: 400,
      message: "Verification code has expired. Request a new code.",
    };
  }

  if (row.attempts >= row.max_attempts) {
    return {
      ok: false,
      status: 429,
      message: "Too many incorrect attempts. Request a new verification code.",
    };
  }

  const candidateHash = hashOtp(email, otp, params.purpose, secret);
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const expectedBuf = Buffer.from(row.otp_hash, "hex");
  const matches =
    candidateBuf.length === expectedBuf.length &&
    timingSafeEqual(candidateBuf, expectedBuf);

  if (!matches) {
    const nextAttempts = row.attempts + 1;
    await admin
      .from("email_otps")
      .update({
        attempts: nextAttempts,
        ...(nextAttempts >= row.max_attempts
          ? { consumed_at: now.toISOString() }
          : {}),
      })
      .eq("id", row.id);

    const remaining = Math.max(0, row.max_attempts - nextAttempts);
    return {
      ok: false,
      status: 400,
      message:
        remaining > 0
          ? `Incorrect code. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`
          : "Too many incorrect attempts. Request a new verification code.",
    };
  }

  await admin
    .from("email_otps")
    .update({ consumed_at: now.toISOString() })
    .eq("id", row.id);

  return { ok: true };
}
