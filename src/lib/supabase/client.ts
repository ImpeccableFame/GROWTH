"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

export function createClient() {
  const environment = getSupabaseEnvironment();
  if (!environment) throw new Error("Supabase is not configured. Add its URL and publishable key to .env.local.");
  return createBrowserClient<Database>(environment.url, environment.key);
}
