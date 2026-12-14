import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import ResetPasswordForm from "./ResetPasswordForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set new password | Sujan Kumar Roy",
  description: "Verify your reset OTP code and set a new password.",
  robots: { index: false, follow: false },
};

interface ResetPasswordPageProps {
  searchParams: Promise<{ email?: string }>;
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email : "";
  const { configured } = await getCurrentSessionProfile();

  return (
    <AuthShell
      eyebrow="Password recovery"
      title="Set a new password"
      description="Enter your email, the 6-digit reset code sent to your inbox, and your new password."
      footer={
        <>
          Need a new reset code?{" "}
          <Link
            href="/forgot-password"
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Request code
          </Link>
        </>
      }
    >
      {configured ? (
        <ResetPasswordForm initialEmail={email} />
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
