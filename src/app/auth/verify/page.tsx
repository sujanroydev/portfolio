import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import VerifyOtpForm from "@/components/auth/VerifyOtpForm";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify email | Sujan Kumar Roy",
  description: "Verify your email address using your 6-digit OTP code.",
  robots: { index: false, follow: false },
};

interface VerifyPageProps {
  searchParams: Promise<{
    next?: string;
    email?: string;
  }>;
}

export default async function VerifyEmailPage({ searchParams }: VerifyPageProps) {
  const params = await searchParams;
  const safeNext = getSafeNextPath(params.next, "/");
  const email = typeof params.email === "string" ? params.email : "";

  const { configured, profile } = await getCurrentSessionProfile();
  if (profile) {
    redirect(safeNext);
  }

  return (
    <AuthShell
      eyebrow="Email verification"
      title="Enter verification code"
      description="Enter the 6-digit OTP sent from hello@sujanroy.in to verify your email address."
      footer={
        <Link
          href="/signin"
          className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
        >
          Back to sign in
        </Link>
      }
    >
      {configured ? (
        <VerifyOtpForm
          initialEmail={email}
          nextPath={safeNext}
          allowEmailEdit
        />
      ) : (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-200"
        >
          Authentication database is not configured yet.
        </p>
      )}
    </AuthShell>
  );
}
