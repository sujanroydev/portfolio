"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import PasswordInput from "@/components/auth/PasswordInput";
import {
  evaluatePasswordPolicy,
  normalizeEmail,
  validateEmail,
} from "@/lib/auth/validation";

interface ResetPasswordFormProps {
  initialEmail?: string;
}

export default function ResetPasswordForm({
  initialEmail = "",
}: ResetPasswordFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    otp?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const policy = evaluatePasswordPolicy(password);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: {
      email?: string;
      otp?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;

    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      nextErrors.otp = "Enter the 6-digit reset code from your email.";
    }

    if (!policy.valid) {
      nextErrors.password = policy.error ?? "Password does not meet requirements.";
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    if (
      nextErrors.email ||
      nextErrors.otp ||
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
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizeEmail(email),
          otp: cleanOtp,
          password,
          confirmPassword,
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
          : "Could not update password.";

      if (!response.ok) {
        if (typeof record.field === "string") {
          setFieldErrors({ [record.field]: message });
        } else {
          setFormError(message);
        }
        return;
      }

      setSuccessMessage(message);
      setPassword("");
      setConfirmPassword("");
      setTimeout(() => {
        router.replace("/signin");
        router.refresh();
      }, 900);
    } catch {
      setFormError("Could not reach the password reset service. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor="reset-email" className="mb-1.5 block text-sm font-medium">
          Email address
        </label>
        <input
          id="reset-email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-invalid={fieldErrors.email ? "true" : undefined}
          className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
        />
        {fieldErrors.email && (
          <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-300">
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="reset-otp" className="mb-1.5 block text-sm font-medium">
          6-digit reset code
        </label>
        <input
          id="reset-otp"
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
          aria-invalid={fieldErrors.otp ? "true" : undefined}
          className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-center font-mono text-xl font-semibold tracking-[0.35em] outline-none transition focus:border-teal-600 dark:border-white/10 dark:bg-[#111518] dark:focus:border-accent"
        />
        {fieldErrors.otp && (
          <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-300">
            {fieldErrors.otp}
          </p>
        )}
      </div>

      <div>
        <PasswordInput
          id="reset-password"
          label="New password"
          autoComplete="new-password"
          required
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Choose a new password"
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
        id="reset-confirm-password"
        label="Confirm new password"
        autoComplete="new-password"
        required
        maxLength={128}
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        placeholder="Re-enter your new password"
        error={fieldErrors.confirmPassword}
      />

      <button
        type="submit"
        disabled={submitting}
        className="min-h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
      >
        {submitting ? "Updating password…" : "Reset password"}
      </button>

      {successMessage && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          {successMessage}
        </p>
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
