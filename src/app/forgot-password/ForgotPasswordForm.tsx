"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";

interface ForgotPasswordFormProps {
  configured: boolean;
}

export default function ForgotPasswordForm({
  configured,
}: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [sentEmail, setSentEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || submitting) return;

    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldError(emailErr);
      return;
    }

    const cleanEmail = normalizeEmail(email);
    setFieldError("");
    setFormError("");
    setSuccessMessage("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });

      const result: unknown = await response.json();
      const message =
        typeof result === "object" &&
        result !== null &&
        "message" in result &&
        typeof result.message === "string"
          ? result.message
          : "Unable to send reset code.";

      if (!response.ok) {
        setFormError(message);
        return;
      }

      setSentEmail(cleanEmail);
      setSuccessMessage(message);
    } catch {
      setFormError("Could not reach the password reset service. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!configured) {
    return (
      <p
        role="alert"
        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-200"
      >
        Authentication database is not configured yet.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-medium">
          Email address
        </label>
        <input
          id="forgot-email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-invalid={fieldError ? "true" : undefined}
          aria-describedby={fieldError ? "forgot-email-error" : undefined}
          className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
            fieldError
              ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
              : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
          }`}
        />
        {fieldError && (
          <p
            id="forgot-email-error"
            role="alert"
            className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
          >
            {fieldError}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
      >
        {submitting ? "Sending reset code…" : "Send 6-digit reset code"}
      </button>

      {successMessage && (
        <div
          role="status"
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <p>{successMessage}</p>
          <Link
            href={`/reset-password?email=${encodeURIComponent(sentEmail)}`}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f]"
          >
            Enter reset code →
          </Link>
        </div>
      )}
      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200"
        >
          {formError}
        </p>
      )}
    </form>
  );
}
