import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import UpdatePublisherStudio from "@/components/updates/UpdatePublisherStudio";
import {
  getCurrentSessionProfile,
  isOwnerProfile,
} from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner updates | Sujan Kumar Roy",
  description: "Publish updates to followers via email and push notifications.",
  robots: { index: false, follow: false },
};

export default async function OwnerUpdatesPage() {
  const { configured, profile } = await getCurrentSessionProfile();

  if (!configured) {
    return (
      <AuthShell
        eyebrow="Owner studio"
        title="Authentication not configured"
        description="Configure your Supabase environment variables to enable owner access."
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
    redirect("/signin?next=/owner/updates");
  }

  if (!isOwnerProfile(profile)) {
    return (
      <AuthShell
        eyebrow="403 Forbidden"
        title="Owner access required"
        description="Only accounts with role === 'owner' can publish and broadcast updates."
        footer={
          <Link
            href="/updates"
            className="font-semibold text-teal-700 no-underline hover:underline dark:text-accent"
          >
            View public updates feed →
          </Link>
        }
      >
        <div className="space-y-4">
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-[#2b171b] dark:text-rose-200">
            Signed in as <strong>{profile.email || "current user"}</strong> (role:{" "}
            <code>{profile.role}</code>). Access is restricted to the site
            owner.
          </p>
          <Link
            href="/"
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white no-underline transition hover:bg-teal-800 dark:bg-accent dark:text-[#08120f] dark:hover:bg-[#6ff5d4]"
          >
            Back to portfolio
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <UpdatePublisherStudio
      apiEndpoint="/api/owner/updates"
      signOutEndpoint="/api/auth/signout"
      signOutMethod="POST"
      backHref="/"
      backLabel="← Back to portfolio"
      badgeLabel="OWNER"
      ownerEmail={profile.email}
    />
  );
}
