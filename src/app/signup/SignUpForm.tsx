"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import PasswordInput from "@/components/auth/PasswordInput";
import ResendVerificationBox from "@/components/auth/ResendVerificationBox";
import {
  evaluatePasswordPolicy,
  normalizeEmail,
  sanitizeFullName,
  validateEmail,
  validateFullName,
} from "@/lib/auth/validation";

interface SignUpFormProps {
  configured: boolean;
  nextPath: string;
}

export default function SignUpForm({ configured, nextPath }: SignUpFormProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState("");
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const policy = evaluatePasswordPolicy(password);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || submitting) return;

    const nextErrors: {
      fullName?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    const nameErr = validateFullName(fullName);
    if (nameErr) nextErrors.fullName = nameErr;

    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;

    if (!policy.valid) {
      nextErrors.password = policy.error ?? "Password does not meet requirements.";
    }

    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    if (
      nextErrors.fullName ||
      nextErrors.email ||
      nextErrors.password ||
      nextErrors.confirmPassword
    ) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setFormError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: sanitizeFullName(fullName),
          email: normalizeEmail(email),
          password,
          confirmPassword,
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
          : "Could not complete registration.";

      if (!response.ok) {
        if (typeof record.field === "string") {
          setFieldErrors({ [record.field]: message });
        } else {
          setFormError(message);
        }
        return;
      }

      setCreatedEmail(
        typeof record.email === "string" ? record.email : normalizeEmail(email),
      );
      setSuccessMessage(message);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setFormError("Could not reach the registration service. Try again.");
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
        Supabase authentication is not configured yet. Set{" "}
        <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your environment.
      </p>
    );
  }

  if (createdEmail) {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <p className="font-semibold">Verify your email address</p>
          <p className="mt-1">{successMessage}</p>
        </div>

        <ResendVerificationBox initialEmail={createdEmail} compact />

        <div className="pt-1 text-center">
          <Link
            href="/signin"
            className="text-sm font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Go to sign in →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <GoogleSignInButton
        nextPath={nextPath}
        disabled={submitting}
        label="Sign up with Google"
      />

      <div className="relative flex items-center py-1">
        <div className="grow border-t border-slate-200 dark:border-white/10" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          or register with email
        </span>
        <div className="grow border-t border-slate-200 dark:border-white/10" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="signup-name" className="mb-1.5 block text-sm font-medium">
            Full name
          </label>
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            required
            maxLength={80}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Sujan Kumar Roy"
            aria-invalid={fieldErrors.fullName ? "true" : undefined}
            aria-describedby={fieldErrors.fullName ? "signup-name-error" : undefined}
            className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
              fieldErrors.fullName
                ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
                : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
            }`}
          />
          {fieldErrors.fullName && (
            <p
              id="signup-name-error"
              role="alert"
              className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
            >
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="signup-email" className="mb-1.5 block text-sm font-medium">
            Email address
          </label>
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            aria-invalid={fieldErrors.email ? "true" : undefined}
            aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
            className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
              fieldErrors.email
                ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
                : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
            }`}
          />
          {fieldErrors.email && (
            <p
              id="signup-email-error"
              role="alert"
              className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <PasswordInput
            id="signup-password"
            label="Password"
            autoComplete="new-password"
            required
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Create a strong password"
            error={fieldErrors.password}
          />
          <ul
            aria-label="Password requirements"
            className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400"
          >
            <li className={policy.checks.minLength ? "text-emerald-600 dark:text-emerald-300" : ""}>
              • 8+ characters
            </li>
            <li className={policy.checks.hasUpper ? "text-emerald-600 dark:text-emerald-300" : ""}>
              • Uppercase letter
            </li>
            <li className={policy.checks.hasLower ? "text-emerald-600 dark:text-emerald-300" : ""}>
              • Lowercase letter
            </li>
            <li className={policy.checks.hasNumber ? "text-emerald-600 dark:text-emerald-300" : ""}>
              • Number
            </li>
            <li className={policy.checks.hasSpecial ? "text-emerald-600 dark:text-emerald-300" : ""}>
              • Special character
            </li>
          </ul>
        </div>

        <PasswordInput
          id="signup-confirm-password"
          label="Confirm password"
          autoComplete="new-password"
          required
          maxLength={128}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          placeholder="Re-enter your password"
          error={fieldErrors.confirmPassword}
        />

        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
        >
          {submitting ? "Creating account…" : "Create account"}
        </button>

        {formError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200"
          >
            {formError}
          </p>
        )}
      </form>
    </div>
  );
}
