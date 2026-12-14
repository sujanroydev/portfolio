import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import ResendVerificationBox from "@/components/auth/ResendVerificationBox";
import { getSafeNextPath } from "@/lib/auth/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Email verification | Sujan Kumar Roy",
  description: "Verify your email address or request a new verification link.",
  robots: { index: false, follow: false },
};

interface VerifyPageProps {
  searchParams: Promise<{
    token_hash?: string;
    type?: string;
    code?: string;
    error?: string;
    error_code?: string;
    status?: string;
    next?: string;
    email?: string;
  }>;
}

export default async function VerifyEmailPage({ searchParams }: VerifyPageProps) {
  const params = await searchParams;

  // Forward verification tokens/codes to the Route Handler so HttpOnly session
  // cookies can be set securely before displaying the verification outcome.
  if (
    params.token_hash ||
    params.code ||
    params.error ||
    params.error_code
  ) {
    const query = new URLSearchParams();
    if (params.token_hash) query.set("token_hash", params.token_hash);
    if (params.type) query.set("type", params.type);
    if (params.code) query.set("code", params.code);
    if (params.error) query.set("error", params.error);
    if (params.error_code) query.set("error_code", params.error_code);
    if (params.next) query.set("next", params.next);
    redirect(`/api/auth/verify?${query.toString()}`);
  }

  const status = params.status ?? "pending";
  const isRecovery = params.type === "recovery";
  const safeNext = getSafeNextPath(params.next, "/account");
  const email = typeof params.email === "string" ? params.email : "";

  if (status === "verified") {
    return (
      <AuthShell
        eyebrow="Email verified"
        title="You're all set"
        description="Your email address has been verified and your account is now active."
        footer={
          <Link
            href="/"
            className="font-medium text-slate-600 no-underline hover:underline dark:text-slate-300"
          >
            Return to portfolio
          </Link>
        }
      >
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-5 shrink-0"
            >
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            <span>Verification complete. Your session is active.</span>
          </div>

          <Link
            href={safeNext}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
          >
            Continue to account
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (status === "expired" || status === "invalid") {
    const isExpired = status === "expired";
    return (
      <AuthShell
        eyebrow="Verification failed"
        title={isExpired ? "Link has expired" : "Invalid verification link"}
        description={
          isRecovery
            ? "This password reset link is expired or invalid. Request a new password reset link below."
            : "This verification link is expired, invalid, or has already been used. Request a fresh link below."
        }
        footer={
          <Link
            href="/signin"
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Back to sign in
          </Link>
        }
      >
        {isRecovery ? (
          <Link
            href="/forgot-password"
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
          >
            Request new password reset link
          </Link>
        ) : (
          <ResendVerificationBox initialEmail={email} />
        )}
      </AuthShell>
    );
  }

  if (status === "unconfigured") {
    return (
      <AuthShell
        eyebrow="Verification unavailable"
        title="Authentication not configured"
        description="Supabase authentication environment variables are not set."
      >
        <Link
          href="/signin"
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
        >
          Go to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Email verification"
      title="Check your inbox"
      description="Open the verification link sent from hello@sujanroy.in. Need another copy?"
      footer={
        <Link
          href="/signin"
          className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
        >
          Back to sign in
        </Link>
      }
    >
      <ResendVerificationBox initialEmail={email} />
    </AuthShell>
  );
}
