import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  if (!getSupabaseEnvironment()) {
    return <AuthShell eyebrow="Account recovery" title="Supabase setup needed." description="Add your project URL and publishable key to .env.local before resetting a password.">
      <AuthForm mode="new-password"/>
    </AuthShell>;
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?error=link-invalid");

  return <AuthShell eyebrow="Account recovery" title="Choose a new password." description="Use at least 10 characters and keep it somewhere safe.">
    <AuthForm mode="new-password"/>
  </AuthShell>;
}

