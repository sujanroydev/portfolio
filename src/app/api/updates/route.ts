import { authJsonResponse } from "@/lib/auth/security";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db =
    createAdminSupabaseClient() ?? (await createServerSupabaseClient());

  if (!db) {
    return authJsonResponse({ updates: [] }, 200);
  }

  const { data, error } = await db
    .from("updates")
    .select("id, title, body, link_url, published_at, created_at")
    .order("published_at", { ascending: false })
    .limit(30);

  if (error) {
    return authJsonResponse({ message: "Could not load updates." }, 500);
  }

  return authJsonResponse({ updates: data ?? [] }, 200);
}
