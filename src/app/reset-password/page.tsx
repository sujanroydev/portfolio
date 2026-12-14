import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import { getServerAuthenticatedUser } from "@/lib/supabase/server";
import ResetPasswordForm from "./ResetPasswordForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set new password | Sujan Kumar Roy",
  description: "Set a new password for your account.",
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage() {
  const { configured, user } = await getServerAuthenticatedUser();

  return (
    <AuthShell
      eyebrow="Password recovery"
      title="Set a new password"
      description="Choose a strong new password for your account."
      footer={
        <Link
          href="/signin"
          className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
        >
          Return to sign in
        </Link>
      }
    >
      {!configured ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-200"
        >
          Supabase authentication is not configured yet.
        </p>
      ) : user ? (
        <ResetPasswordForm />
      ) : (
        <div className="space-y-4">
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-200"
          >
            Your password reset link is missing, expired, or has already been
            used. Request a fresh link to continue.
          </p>
          <Link
            href="/forgot-password"
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
          >
            Request new reset link
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
