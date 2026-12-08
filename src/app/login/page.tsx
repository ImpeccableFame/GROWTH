import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnvironment } from "@/lib/supabase/env";

type LoginPageProps = { searchParams: Promise<{ registered?: string; error?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  if (getSupabaseEnvironment()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) redirect("/dashboard");
  }

  const message = params.registered === "1"
    ? "Your account was created. Check your email to confirm it, then sign in."
    : params.error === "link-invalid"
      ? "That sign-in link is invalid or expired. Request a new one and try again."
      : params.error === "setup"
        ? "Supabase is not configured yet. Check the project setup and try again."
        : undefined;

  return <AuthShell eyebrow="Welcome back" title="Make room for what matters." description="Sign in to return to your plans, rhythms and reflections.">
    {message && <p className="mb-4 rounded-lg border border-[#dce9dc] bg-[#f2f8f1] px-3 py-2.5 text-[14px] leading-relaxed text-[#426743]" role="status">{message}</p>}
    <AuthForm mode="sign-in"/>
  </AuthShell>;
}

