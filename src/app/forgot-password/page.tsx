import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import {
  getServerAuthenticatedUser,
  isUserEmailVerified,
} from "@/lib/supabase/server";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot password | Sujan Kumar Roy",
  description: "Request a password reset email for your account.",
  robots: { index: false, follow: false },
};

export default async function ForgotPasswordPage() {
  const { configured, user } = await getServerAuthenticatedUser();
  if (user && isUserEmailVerified(user)) {
    redirect("/account");
  }

  return (
    <AuthShell
      eyebrow="Password recovery"
      title="Reset your password"
      description="Enter the email address associated with your account and we will send a secure reset link."
      footer={
        <>
          Remembered your password?{" "}
          <Link
            href="/signin"
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Back to sign in
          </Link>
        </>
      }
    >
      <ForgotPasswordForm configured={configured} />
    </AuthShell>
  );
}
