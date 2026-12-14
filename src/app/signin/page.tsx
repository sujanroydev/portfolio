import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import { getSafeNextPath } from "@/lib/auth/validation";
import SignInForm from "./SignInForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in | Sujan Kumar Roy",
  description: "Sign in to your account with Google or email and password.",
  robots: { index: false, follow: false },
};

const ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Google sign-in was canceled before completion.",
  oauth_failed: "Google sign-in could not be completed. Please try again.",
  oauth_missing_code: "The Google authentication response was incomplete.",
  oauth_exchange_failed:
    "Could not verify your Google sign-in session. Please try again.",
  oauth_profile_failed:
    "Signed in with Google, but failed to save your profile to Supabase.",
  oauth_provider: "Unsupported authentication provider requested.",
  rate_limited: "Too many sign-in attempts. Please wait a moment and try again.",
  auth_unconfigured: "Authentication is not configured yet.",
};

interface SignInPageProps {
  searchParams: Promise<{
    next?: string;
    error?: string;
    reason?: string;
  }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const nextPath = getSafeNextPath(params.next, "/");

  const { configured, profile } = await getCurrentSessionProfile();
  if (profile) {
    redirect(nextPath);
  }

  const initialErrorMessage =
    params.reason === "unverified"
      ? "Please verify your email address before accessing your account."
      : params.error
        ? (ERROR_MESSAGES[params.error] ?? "Unable to complete sign-in.")
        : "";

  const signUpHref =
    nextPath !== "/"
      ? `/signup?next=${encodeURIComponent(nextPath)}`
      : "/signup";

  return (
    <AuthShell
      eyebrow="Account access"
      title="Welcome back"
      description="Sign in with your Google account or email and password."
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            href={signUpHref}
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Create one
          </Link>
        </>
      }
    >
      <SignInForm
        configured={configured}
        nextPath={nextPath}
        initialErrorMessage={initialErrorMessage}
        showInitialResend={params.reason === "unverified"}
      />
    </AuthShell>
  );
}
