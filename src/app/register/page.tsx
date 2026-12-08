import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

export default async function RegisterPage() {
  if (getSupabaseEnvironment()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) redirect("/dashboard");
  }

  return <AuthShell eyebrow="Begin with intention" title="A little space to grow." description="Create your private workspace. We’ll start with your 2027 plan and the six GROWTH pillars.">
    <AuthForm mode="sign-up"/>
  </AuthShell>;
}

