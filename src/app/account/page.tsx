import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { getCurrentSessionProfile } from "@/lib/auth/session";
import AccountClient from "./AccountClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account | Sujan Kumar Roy",
  description: "Manage your account details and profile.",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const { configured, profile } = await getCurrentSessionProfile();

  if (!configured) {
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

  if (!profile) {
    redirect("/signin?next=/account");
  }

  return <AccountClient initialProfile={profile} />;
}
