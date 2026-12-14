import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, getSupabaseServiceRoleKey } from "./config";

/**
 * Server-only Supabase database client using the service role key.
 * Used exclusively on the server (Route Handlers / Server Components) to store
 * and read Google OAuth user profiles and notifications in Supabase PostgreSQL.
 */
export function createAdminSupabaseClient(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error("createAdminSupabaseClient must never be called in the browser.");
  }

  const publicConfig = getSupabasePublicConfig();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!publicConfig || !serviceRoleKey) {
    return null;
  }

  return createClient(publicConfig.url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
