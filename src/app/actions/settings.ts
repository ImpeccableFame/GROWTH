"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export async function saveSettingsAction(formData: FormData) {
  const parsed = z.object({
    displayName: z.string().trim().min(1).max(100),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    timezone: z.string().trim().min(1).max(80),
    theme: z.enum(["light", "dark", "system"]),
    annualPlanStartMonth: z.coerce.number().int().min(1).max(12),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/settings?error=invalid");
  try { new Intl.DateTimeFormat("en", { timeZone: parsed.data.timezone }); } catch { redirect("/settings?error=invalid"); }

  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const [{ error: profileError }, { error: preferenceError }] = await Promise.all([
    supabase.from("profiles").update({ display_name: parsed.data.displayName }).eq("id", userId),
    supabase.from("user_preferences").upsert({
      user_id: userId,
      workspace_id: workspaceId,
      currency: parsed.data.currency.toUpperCase(),
      timezone: parsed.data.timezone,
      theme: parsed.data.theme,
      annual_plan_start_month: parsed.data.annualPlanStartMonth,
    }, { onConflict: "user_id,workspace_id" }),
  ]);
  if (profileError || preferenceError) redirect("/settings?error=save");
  const cookieStore = await cookies();
  cookieStore.set("growth-theme", parsed.data.theme, { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}
