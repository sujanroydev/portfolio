import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { getSafeNextPath } from "@/lib/auth/validation";
import {
  getServerAuthenticatedUser,
  isUserEmailVerified,
} from "@/lib/supabase/server";
import SignUpForm from "./SignUpForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create account | Sujan Kumar Roy",
  description: "Register a new account with Google or email and password.",
  robots: { index: false, follow: false },
};

interface SignUpPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const params = await searchParams;
  const nextPath = getSafeNextPath(params.next, "/account");

  const { configured, user } = await getServerAuthenticatedUser();
  if (user && isUserEmailVerified(user)) {
    redirect(nextPath);
  }

  const signInHref =
    nextPath !== "/account"
      ? `/signin?next=${encodeURIComponent(nextPath)}`
      : "/signin";

  return (
    <AuthShell
      eyebrow="Create account"
      title="Get started"
      description="Create an account to manage your profile. Email verification is required before signing in."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href={signInHref}
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm configured={configured} nextPath={nextPath} />
    </AuthShell>
  );
}
