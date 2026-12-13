"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

const goalSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(4000).default(""),
  annualPlanId: z.uuid(),
  pillarId: z.uuid(),
  measurementType: z.enum(["numeric", "milestone", "binary", "habit", "qualitative"]),
  targetValue: z.string().optional(),
  measurementUnit: z.string().trim().max(40).optional(),
  deadline: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]),
});

function formObject(formData: FormData) {
  return Object.fromEntries(formData);
}

export async function createGoalAction(formData: FormData) {
  const result = goalSchema.safeParse(formObject(formData));
  if (!result.success) redirect("/goals?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();

  const [{ data: plan }, { data: pillar }] = await Promise.all([
    supabase.from("annual_plans").select("id").eq("id", result.data.annualPlanId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("pillars").select("id,annual_plan_id").eq("id", result.data.pillarId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (!plan || !pillar || pillar.annual_plan_id !== plan.id) redirect("/goals?error=plan");

  const targetValue = result.data.targetValue?.trim() ? Number(result.data.targetValue) : null;
  if (result.data.measurementType === "numeric" && (targetValue === null || !Number.isFinite(targetValue) || targetValue <= 0)) {
    redirect("/goals?error=target");
  }

  const { error } = await supabase.from("goals").insert({
    workspace_id: workspaceId,
    annual_plan_id: plan.id,
    pillar_id: pillar.id,
    title: result.data.title,
    description: result.data.description,
    measurement_type: result.data.measurementType,
    target_value: targetValue,
    measurement_unit: result.data.measurementUnit || null,
    deadline: result.data.deadline || null,
    priority: result.data.priority,
    status: "not_started",
    created_by: userId,
  });
  if (error) redirect("/goals?error=save");
  redirect("/goals?created=1");
}

export async function updateGoalAction(formData: FormData) {
  const parsed = goalSchema.extend({ goalId: z.uuid() }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: existing }, { data: plan }, { data: pillar }] = await Promise.all([
    supabase.from("goals").select("id").eq("id", parsed.data.goalId).eq("workspace_id", workspaceId).is("archived_at", null).maybeSingle(),
    supabase.from("annual_plans").select("id").eq("id", parsed.data.annualPlanId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("pillars").select("id,annual_plan_id").eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (!existing) redirect("/goals?error=save");
  if (!plan || !pillar || pillar.annual_plan_id !== plan.id) redirect("/goals?error=plan");
  const targetValue = parsed.data.targetValue?.trim() ? Number(parsed.data.targetValue) : null;
  if (parsed.data.measurementType === "numeric" && (targetValue === null || !Number.isFinite(targetValue) || targetValue <= 0)) redirect("/goals?error=target");
  const { error } = await supabase.from("goals").update({
    annual_plan_id: plan.id,
    pillar_id: pillar.id,
    title: parsed.data.title,
    description: parsed.data.description,
    measurement_type: parsed.data.measurementType,
    target_value: parsed.data.measurementType === "numeric" ? targetValue : null,
    measurement_unit: parsed.data.measurementUnit || null,
    deadline: parsed.data.deadline || null,
    priority: parsed.data.priority,
  }).eq("id", existing.id).eq("workspace_id", workspaceId);
  if (error) redirect("/goals?error=save");
  redirect(`/goals/${existing.id}?edited=1`);
}

export async function updateGoalProgressAction(formData: FormData) {
  const parsed = z.object({
    goalId: z.uuid(),
    currentValue: z.coerce.number().finite().nonnegative(),
    note: z.string().trim().max(2000).optional(),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: goal } = await supabase.from("goals").select("id,target_value").eq("id", parsed.data.goalId).eq("workspace_id", workspaceId).maybeSingle();
  if (!goal) redirect("/goals?error=save");
  const complete = goal.target_value !== null && parsed.data.currentValue >= goal.target_value;
  const { error } = await supabase.from("goals").update({
    current_value: parsed.data.currentValue,
    status: complete ? "completed" : "in_progress",
    completed_at: complete ? new Date().toISOString() : null,
  }).eq("id", parsed.data.goalId).eq("workspace_id", workspaceId);
  if (error) redirect(`/goals?error=save`);
  redirect(`/goals/${parsed.data.goalId}?updated=1`);
}

export async function updateQualitativeProgressAction(formData: FormData) {
  const parsed = z.object({
    goalId: z.uuid(),
    progress: z.coerce.number().int().min(0).max(100),
    note: z.string().trim().min(1).max(2000),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("goals").update({
    manual_progress: parsed.data.progress,
    progress_note: parsed.data.note,
    status: parsed.data.progress === 100 ? "completed" : "in_progress",
    completed_at: parsed.data.progress === 100 ? new Date().toISOString() : null,
  }).eq("id", parsed.data.goalId).eq("workspace_id", workspaceId);
  if (error) redirect("/goals?error=save");
  redirect(`/goals/${parsed.data.goalId}?updated=1`);
}

export async function setGoalStatusAction(formData: FormData) {
  const parsed = z.object({
    goalId: z.uuid(),
    status: z.enum(["not_started", "in_progress", "completed", "on_hold", "cancelled"]),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("goals").update({
    status: parsed.data.status,
    completed_at: parsed.data.status === "completed" ? new Date().toISOString() : null,
  }).eq("id", parsed.data.goalId).eq("workspace_id", workspaceId);
  if (error) redirect("/goals?error=save");
  redirect(`/goals/${parsed.data.goalId}?updated=1`);
}

export async function archiveGoalAction(formData: FormData) {
  const parsed = z.object({ goalId: z.uuid() }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("goals").update({ archived_at: new Date().toISOString() })
    .eq("id", parsed.data.goalId).eq("workspace_id", workspaceId);
  if (error) redirect("/goals?error=save");
  redirect("/goals?archived=1");
}

export async function addMilestoneAction(formData: FormData) {
  const parsed = z.object({
    goalId: z.uuid(),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    targetDate: z.string().optional(),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: existing } = await supabase.from("milestones").select("sort_order")
    .eq("goal_id", parsed.data.goalId).eq("workspace_id", workspaceId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("milestones").insert({
    workspace_id: workspaceId,
    goal_id: parsed.data.goalId,
    title: parsed.data.title,
    description: parsed.data.description,
    target_date: parsed.data.targetDate || null,
    sort_order: (existing?.sort_order ?? 0) + 1,
  });
  if (error) redirect("/goals?error=save");
  redirect(`/goals/${parsed.data.goalId}?milestone=added`);
}

export async function toggleMilestoneAction(formData: FormData) {
  const parsed = z.object({
    goalId: z.uuid(),
    milestoneId: z.uuid(),
    completed: z.enum(["true", "false"]),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/goals?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const complete = parsed.data.completed === "true";
  const { error } = await supabase.from("milestones").update({
    status: complete ? "completed" : "not_started",
    completed_at: complete ? new Date().toISOString() : null,
  }).eq("id", parsed.data.milestoneId).eq("goal_id", parsed.data.goalId).eq("workspace_id", workspaceId);
  if (error) redirect("/goals?error=save");
  redirect(`/goals/${parsed.data.goalId}?milestone=updated`);
}

