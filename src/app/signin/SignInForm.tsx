"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import PasswordInput from "@/components/auth/PasswordInput";
import VerifyOtpForm from "@/components/auth/VerifyOtpForm";
import { normalizeEmail, validateEmail } from "@/lib/auth/validation";

interface SignInFormProps {
  configured: boolean;
  nextPath: string;
  initialErrorMessage?: string;
  showInitialResend?: boolean;
}

export default function SignInForm({
  configured,
  nextPath,
  initialErrorMessage = "",
  showInitialResend = false,
}: SignInFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState(initialErrorMessage);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(
    showInitialResend ? "" : null,
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || submitting) return;

    const nextFieldErrors: { email?: string; password?: string } = {};
    const emailErr = validateEmail(email);
    if (emailErr) nextFieldErrors.email = emailErr;
    if (!password) nextFieldErrors.password = "Password is required.";

    if (nextFieldErrors.email || nextFieldErrors.password) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setFieldErrors({});
    setFormError("");
    setUnverifiedEmail(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizeEmail(email),
          password,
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
          : "Unable to sign in. Please try again.";

      if (!response.ok) {
        if (record.code === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(
            typeof record.email === "string"
              ? record.email
              : normalizeEmail(email),
          );
        }
        setFormError(message);
        return;
      }

      const redirectTo =
        typeof record.redirectTo === "string" ? record.redirectTo : nextPath;
      setPassword("");
      router.replace(redirectTo);
      router.refresh();
    } catch {
      setFormError("Could not reach the sign-in service. Try again.");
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

  return (
    <div className="space-y-5">
      <GoogleSignInButton nextPath={nextPath} disabled={submitting} />

      <div className="relative flex items-center py-1">
        <div className="grow border-t border-slate-200 dark:border-white/10" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          or with email
        </span>
        <div className="grow border-t border-slate-200 dark:border-white/10" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="signin-email" className="mb-1.5 block text-sm font-medium">
            Email address
          </label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            aria-invalid={fieldErrors.email ? "true" : undefined}
            aria-describedby={fieldErrors.email ? "signin-email-error" : undefined}
            className={`min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition dark:bg-[#111518] ${
              fieldErrors.email
                ? "border-rose-400 focus:border-rose-500 dark:border-rose-400/60"
                : "border-slate-200 focus:border-teal-600 dark:border-white/10 dark:focus:border-accent"
            }`}
          />
          {fieldErrors.email && (
            <p
              id="signin-email-error"
              role="alert"
              className="mt-1.5 text-xs text-rose-600 dark:text-rose-300"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        <PasswordInput
          id="signin-password"
          label="Password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          error={fieldErrors.password}
        />

        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
        >
          {submitting ? "Signing in…" : "Sign in"}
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

      {unverifiedEmail !== null && (
        <div className="pt-1">
          <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            Verify your email with a 6-digit code:
          </p>
          <VerifyOtpForm
            initialEmail={unverifiedEmail}
            nextPath={nextPath}
            compact
          />
        </div>
      )}
    </div>
  );
}
