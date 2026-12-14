import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import {
  createServerSupabaseClient,
  isUserEmailVerified,
} from "@/lib/supabase/server";
import type { Profile } from "@/types/auth";
import AccountClient from "./AccountClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account | Sujan Kumar Roy",
  description: "Manage your account details and profile.",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return (
      <AuthShell
        eyebrow="Account"
        title="Authentication not configured"
        description="Configure your Supabase environment variables to enable account access."
      >
        <Link
          href="/"
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
        >
          Return to portfolio
        </Link>
      </AuthShell>
    );
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/signin?next=/account");
  }

  if (!isUserEmailVerified(user)) {
    redirect("/signin?next=/account&reason=unverified");
  }

  const { data: dbProfile } = await supabase
    .from("profiles")
    .select("id, full_name, email, avatar_url, provider, created_at, updated_at")
    .eq("id", user.id)
    .maybeSingle();

  const metadataName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : null;
  const metadataAvatar =
    typeof user.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user.user_metadata?.picture === "string"
        ? user.user_metadata.picture
        : null;
  const authProvider =
    typeof user.app_metadata?.provider === "string"
      ? user.app_metadata.provider
      : "email";

  const profile: Profile = dbProfile ?? {
    id: user.id,
    full_name: metadataName,
    email: user.email ?? null,
    avatar_url: metadataAvatar,
    provider: authProvider,
    created_at: user.created_at,
    updated_at: user.updated_at ?? user.created_at,
  };

  return <AccountClient initialProfile={profile} />;
}
