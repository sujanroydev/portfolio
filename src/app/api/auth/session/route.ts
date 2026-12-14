import { authJsonResponse } from "@/lib/auth/security";
import { getCurrentSessionProfile } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { profile, unreadNotifications } = await getCurrentSessionProfile();

  if (!profile) {
    return authJsonResponse(
      { authenticated: false, user: null, unreadNotifications: 0 },
      200,
    );
  }

  return authJsonResponse(
    {
      authenticated: true,
      user: {
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        avatarUrl: profile.avatar_url,
        provider: profile.provider,
        role: profile.role,
      },
      unreadNotifications,
    },
    200,
  );
}
