"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { AuthActionState } from "@/lib/auth-action-state";
import { getSupabaseEnvironment } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const signInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1, "Enter your password."),
});

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(60, "Name must be 60 characters or fewer."),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(10, "Use at least 10 characters.").max(128, "Password must be 128 characters or fewer."),
});

const emailSchema = z.object({ email: z.email().trim().toLowerCase() });

export async function signInAction(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your email and password." };
  if (!getSupabaseEnvironment()) return { error: "Add your Supabase URL and publishable key to .env.local to enable sign in." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email and password did not match. Try again." };

  const { error: setupError } = await supabase.rpc("ensure_workspace");
  if (setupError) return { error: "Your account is signed in, but workspace setup needs attention. Please try again." };
  redirect("/dashboard");
}

export async function signUpAction(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details and try again." };
  if (!getSupabaseEnvironment()) return { error: "Add your Supabase URL and publishable key to .env.local to enable account creation." };

  const supabase = await createClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { name: parsed.data.name },
      emailRedirectTo: `${appUrl}/auth/confirm?next=%2Fdashboard`,
    },
  });

  if (error) {
    const diagnostic = process.env.NODE_ENV === "development"
      ? ` Supabase returned: ${error.message}${error.code ? ` (${error.code})` : ""}`
      : " Check your details and try again.";
    return { error: `We couldn’t create the account.${diagnostic}` };
  }
  if (!data.session) redirect("/login?registered=1");

  const { error: setupError } = await supabase.rpc("ensure_workspace");
  if (setupError) return { error: "Your account is ready, but workspace setup needs attention. Please sign in to retry." };
  redirect("/dashboard");
}

export async function requestPasswordResetAction(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = emailSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email address." };
  if (!getSupabaseEnvironment()) return { error: "Add your Supabase URL and publishable key to .env.local to enable password recovery." };

  const supabase = await createClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl}/auth/confirm?next=%2Freset-password`,
  });
  return { message: "If an account uses that email, a password reset link is on its way." };
}

export async function updatePasswordAction(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = z.object({
    password: z.string().min(10, "Use at least 10 characters.").max(128),
    confirmPassword: z.string(),
  }).refine((values) => values.password === values.confirmPassword, {
    message: "Your passwords do not match.",
    path: ["confirmPassword"],
  }).safeParse(Object.fromEntries(formData));

  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your new password." };
  if (!getSupabaseEnvironment()) return { error: "Supabase is not configured. Add its URL and publishable key to .env.local." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "We couldn’t update your password. Request a fresh reset link and try again." };
  redirect("/dashboard");
}

export async function signOutAction() {
  if (getSupabaseEnvironment()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
