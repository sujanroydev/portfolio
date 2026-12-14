"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";

interface VerifyOtpFormProps {
  initialEmail?: string;
  nextPath?: string;
  allowEmailEdit?: boolean;
  compact?: boolean;
}

export default function VerifyOtpForm({
  initialEmail = "",
  nextPath = "/",
  allowEmailEdit = false,
  compact = false,
}: VerifyOtpFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifying || resending) return;

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      setStatusMessage("");
      return;
    }

    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErrorMessage("Enter the 6-digit verification code from your email.");
      setStatusMessage("");
      return;
    }

    setVerifying(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizeEmail(email),
          otp: cleanOtp,
          next: nextPath,
        }),
      });

      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      const message =
        typeof record.message === "string"
          ? record.message
          : "Could not verify code.";

      if (!response.ok) {
        setErrorMessage(message);
        return;
      }

      setStatusMessage(message);
      const redirectTo =
        typeof record.redirectTo === "string" ? record.redirectTo : nextPath;
      router.replace(redirectTo);
      router.refresh();
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (resending || verifying) return;

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      setStatusMessage("");
      return;
    }

    setResending(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizeEmail(email) }),
      });

      const result: unknown = await response.json();
      const record =
        typeof result === "object" && result !== null
          ? (result as Record<string, unknown>)
          : {};
      const message =
        typeof record.message === "string"
          ? record.message
          : "Unable to resend verification code.";

      if (!response.ok) {
        setErrorMessage(message);
        return;
      }

      setStatusMessage(message);
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div
      className={
        compact
          ? "rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm dark:border-amber-300/20 dark:bg-amber-300/10"
          : "space-y-4"
      }
    >
      <form onSubmit={handleVerify} noValidate className="space-y-3">
        {(allowEmailEdit || !initialEmail) && (
          <div>
            <label
              htmlFor="verify-otp-email"
              className="mb-1.5 block text-sm font-medium"
            >
              Email address
            </label>
            <input
              id="verify-otp-email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="verify-otp-code"
            className="mb-1.5 block text-sm font-medium"
          >
            6-digit verification code
          </label>
          <input
            id="verify-otp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={6}
            value={otp}
            onChange={(event) =>
              setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
            }
            placeholder="000000"
            className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-center font-mono text-xl font-semibold tracking-[0.35em] outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
          />
        </div>

        <button
          type="submit"
          disabled={verifying || resending}
          className="min-h-11 w-full cursor-pointer rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
        >
          {verifying ? "Verifying code…" : "Verify email & continue"}
        </button>

        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={resending || verifying}
          className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-[#111518] dark:text-slate-200 dark:hover:bg-white/[0.06]"
        >
          {resending ? "Sending new code…" : "Resend 6-digit code"}
        </button>
      </form>

      {statusMessage && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-5 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-5 text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200"
        >
          {errorMessage}
        </p>
      )}
    </div>
  );
}
