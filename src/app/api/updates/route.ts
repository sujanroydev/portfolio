import { authJsonResponse } from "@/lib/auth/security";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return authJsonResponse({ updates: [] }, 200);
  }

  const { data, error } = await admin
    .from("updates")
    .select("id, title, body, link_url, published_at, created_at")
    .order("published_at", { ascending: false })
    .limit(30);

  if (error) {
    return authJsonResponse({ message: "Could not load updates." }, 500);
  }

  return authJsonResponse({ updates: data ?? [] }, 200);
}
