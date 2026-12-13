"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

function formObject(formData: FormData) {
  return Object.fromEntries(formData);
}

export async function createHabitAction(formData: FormData) {
  const parsed = z.object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    annualPlanId: z.uuid(),
    pillarId: z.uuid(),
    linkedGoalId: z.union([z.uuid(), z.literal("")]).optional(),
    frequency: z.enum(["daily", "weekly"]),
    targetPerPeriod: z.coerce.number().positive().max(100),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/habits?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: plan }, { data: pillar }] = await Promise.all([
    supabase.from("annual_plans").select("id").eq("id", parsed.data.annualPlanId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("pillars").select("id,annual_plan_id").eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (!plan || !pillar || pillar.annual_plan_id !== plan.id) redirect("/habits?error=plan");
  if (parsed.data.linkedGoalId) {
    const { data: goal } = await supabase.from("goals").select("id,annual_plan_id")
      .eq("id", parsed.data.linkedGoalId).eq("workspace_id", workspaceId).maybeSingle();
    if (!goal || goal.annual_plan_id !== plan.id) redirect("/habits?error=goal");
  }

  const [{ data: preferences }, { data: workspace }] = await Promise.all([
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const today = localDateInTimezone(preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos");
  const { error } = await supabase.from("habits").insert({
    workspace_id: workspaceId,
    annual_plan_id: plan.id,
    pillar_id: pillar.id,
    linked_goal_id: parsed.data.linkedGoalId || null,
    title: parsed.data.title,
    description: parsed.data.description,
    frequency: parsed.data.frequency,
    target_per_period: parsed.data.targetPerPeriod,
    starts_on: today,
  });
  if (error) redirect("/habits?error=save");
  redirect("/habits?created=1");
}

export async function updateHabitAction(formData: FormData) {
  const parsed = z.object({
    habitId: z.uuid(),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    annualPlanId: z.uuid(),
    pillarId: z.uuid(),
    linkedGoalId: z.union([z.uuid(), z.literal("")]).optional(),
    frequency: z.enum(["daily", "weekly"]),
    targetPerPeriod: z.coerce.number().positive().max(100),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/habits?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: habit }, { data: plan }, { data: pillar }] = await Promise.all([
    supabase.from("habits").select("id,annual_plan_id").eq("id", parsed.data.habitId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("annual_plans").select("id").eq("id", parsed.data.annualPlanId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("pillars").select("id,annual_plan_id").eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (!habit || !plan || !pillar || pillar.annual_plan_id !== plan.id || habit.annual_plan_id !== plan.id) redirect("/habits?error=plan");
  if (parsed.data.linkedGoalId) {
    const { data: goal } = await supabase.from("goals").select("id,annual_plan_id")
      .eq("id", parsed.data.linkedGoalId).eq("workspace_id", workspaceId).maybeSingle();
    if (!goal || goal.annual_plan_id !== plan.id) redirect("/habits?error=goal");
  }
  const { error } = await supabase.from("habits").update({
    title: parsed.data.title,
    description: parsed.data.description,
    pillar_id: pillar.id,
    linked_goal_id: parsed.data.linkedGoalId || null,
    frequency: parsed.data.frequency,
    target_per_period: parsed.data.targetPerPeriod,
  }).eq("id", habit.id).eq("workspace_id", workspaceId);
  if (error) redirect("/habits?error=save");
  redirect("/habits?updated=1");
}

export async function logHabitAction(formData: FormData) {
  const parsed = z.object({
    habitId: z.uuid(),
    loggedFor: z.iso.date(),
    completed: z.enum(["true", "false"]),
    note: z.string().trim().max(1000).optional(),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/habits?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: habit } = await supabase.from("habits").select("id").eq("id", parsed.data.habitId)
    .eq("workspace_id", workspaceId).eq("is_active", true).maybeSingle();
  if (!habit) redirect("/habits?error=habit");

  const { error } = await supabase.from("habit_logs").upsert({
    workspace_id: workspaceId,
    habit_id: parsed.data.habitId,
    logged_for: parsed.data.loggedFor,
    completed: parsed.data.completed === "true",
    note: parsed.data.note || null,
  }, { onConflict: "habit_id,logged_for" });
  if (error) redirect("/habits?error=save");
  redirect("/habits?logged=1");
}

export async function setHabitActiveAction(formData: FormData) {
  const parsed = z.object({
    habitId: z.uuid(),
    isActive: z.enum(["true", "false"]),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/habits?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("habits").update({ is_active: parsed.data.isActive === "true" })
    .eq("id", parsed.data.habitId).eq("workspace_id", workspaceId);
  if (error) redirect("/habits?error=save");
  redirect("/habits?updated=1");
}

