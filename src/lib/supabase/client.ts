"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "./config";

let browserClient: SupabaseClient | null = null;

/**
 * Returns a singleton Supabase browser client for client-side operations.
 * Session cookies remain HttpOnly and managed server-side so refresh tokens
 * are never exposed to client JavaScript.
 */
export function createBrowserSupabaseClient(): SupabaseClient {
  const config = getSupabasePublicConfig();
  if (!config) {
    throw new Error(
      "Supabase public environment variables are not configured.",
    );
  }

  if (!browserClient) {
    browserClient = createBrowserClient(config.url, config.anonKey, {
      isSingleton: true,
    });
  }

  return browserClient;
}
