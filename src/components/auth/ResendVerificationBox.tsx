"use client";

import { useState, type FormEvent } from "react";
import { validateEmail } from "@/lib/auth/validation";

interface ResendVerificationBoxProps {
  initialEmail?: string;
  compact?: boolean;
}

export default function ResendVerificationBox({
  initialEmail = "",
  compact = false,
}: ResendVerificationBoxProps) {
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleResend(event?: FormEvent<HTMLFormElement>) {
    if (event) event.preventDefault();
    if (submitting) return;

    const emailError = validateEmail(email);
    if (emailError) {
      setErrorMessage(emailError);
      setStatusMessage("");
      return;
    }

    setSubmitting(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const result: unknown = await response.json();
      const message =
        typeof result === "object" &&
        result !== null &&
        "message" in result &&
        typeof result.message === "string"
          ? result.message
          : "Unable to resend verification email.";

      if (!response.ok) {
        setErrorMessage(message);
        return;
      }

      setStatusMessage(message);
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={
        compact
          ? "rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm dark:border-amber-300/20 dark:bg-amber-300/10"
          : "space-y-4"
      }
    >
      <form onSubmit={handleResend} className="space-y-3">
        <div>
          <label
            htmlFor="resend-verification-email"
            className="mb-1.5 block text-sm font-medium"
          >
            Email address
          </label>
          <input
            id="resend-verification-email"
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
        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-[#111518] dark:text-slate-100 dark:hover:bg-white/[0.06]"
        >
          {submitting ? "Sending verification email…" : "Resend verification email"}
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
