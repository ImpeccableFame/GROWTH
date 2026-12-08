import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

export async function createClient() {
  const environment = getSupabaseEnvironment();
  if (!environment) throw new Error("Supabase is not configured. Add its URL and publishable key to .env.local.");

  const cookieStore = await cookies();
  return createServerClient<Database>(environment.url, environment.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. The Proxy refreshes sessions for requests.
        }
      },
    },
  });
}
