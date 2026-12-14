import type { Metadata } from "next";
import {
  getCurrentSessionProfile,
  getSessionDbClient,
} from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { FollowPreferences, PortfolioUpdate } from "@/types/auth";
import UpdatesClient from "./UpdatesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Updates & Follow | Sujan Kumar Roy",
  description:
    "Follow Sujan Kumar Roy for project announcements via email and browser push notifications.",
};

export default async function UpdatesPage() {
  const { profile, unreadNotifications, sessionVia } =
    await getCurrentSessionProfile();

  const admin = createAdminSupabaseClient();
  const publicDb = admin ?? (await createServerSupabaseClient());

  let updates: PortfolioUpdate[] = [];
  let followerCount = 0;

  if (publicDb) {
    const { data } = await publicDb
      .from("updates")
      .select("id, title, body, link_url, published_at, created_at")
      .order("published_at", { ascending: false })
      .limit(30);
    updates = data ?? [];
  }

  if (admin) {
    const { count } = await admin
      .from("followers")
      .select("user_id", { count: "exact", head: true });
    followerCount = count ?? 0;
  }

  let initialFollow: FollowPreferences = {
    following: false,
    emailEnabled: true,
    pushEnabled: true,
    hasPushSubscription: false,
    followerCount,
  };

  if (profile && sessionVia) {
    const userDb = await getSessionDbClient(sessionVia);
    if (userDb) {
      const [{ data: followRow }, { count: pushCount }] = await Promise.all([
        userDb
          .from("followers")
          .select("user_id, email_enabled, push_enabled")
          .eq("user_id", profile.id)
          .maybeSingle(),
        userDb
          .from("push_subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", profile.id),
      ]);

      initialFollow = {
        following: Boolean(followRow),
        emailEnabled: followRow ? Boolean(followRow.email_enabled) : true,
        pushEnabled: followRow ? Boolean(followRow.push_enabled) : true,
        hasPushSubscription: (pushCount ?? 0) > 0,
        followerCount,
      };
    }
  }

  const initialUser = profile
    ? {
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        avatarUrl: profile.avatar_url,
        provider: profile.provider,
        role: profile.role,
      }
    : null;

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

  return (
    <UpdatesClient
      initialUser={initialUser}
      initialUnreadCount={unreadNotifications}
      initialFollow={initialFollow}
      initialUpdates={updates}
      vapidPublicKey={vapidPublicKey}
    />
  );
}
