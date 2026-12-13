"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { localDateTimeToUtc, requireWorkspaceContext } from "@/lib/workspace-context";

function formObject(formData: FormData) {
  return Object.fromEntries(formData);
}

export async function createTaskAction(formData: FormData) {
  const parsed = z.object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(4000).default(""),
    priority: z.enum(["low", "medium", "high", "critical"]),
    dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional().or(z.literal("")),
    goalId: z.union([z.uuid(), z.literal("")]).optional(),
    milestoneId: z.union([z.uuid(), z.literal("")]).optional(),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/tasks?error=invalid");

  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { data: workspace, error: workspaceError } = await supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle();
  if (workspaceError || !workspace?.timezone) redirect("/tasks?error=save");
  let goalId = parsed.data.goalId || null;
  const milestoneId = parsed.data.milestoneId || null;
  if (milestoneId) {
    const { data: milestone } = await supabase.from("milestones").select("id,goal_id")
      .eq("id", milestoneId).eq("workspace_id", workspaceId).maybeSingle();
    if (!milestone || (goalId && milestone.goal_id !== goalId)) redirect("/tasks?error=association");
    if (!goalId) goalId = milestone.goal_id;
  }
  if (goalId) {
    const { data: goal } = await supabase.from("goals").select("id").eq("id", goalId).eq("workspace_id", workspaceId).maybeSingle();
    if (!goal) redirect("/tasks?error=association");
  }

  const dueParts = parsed.data.dueAt?.split("T");
  const timeParts = dueParts?.[1]?.split(":").map(Number);
  const dueAt = dueParts && timeParts ? localDateTimeToUtc(dueParts[0], timeParts[0], workspace.timezone, timeParts[1]) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) redirect("/tasks?error=invalid");
  const { error } = await supabase.from("tasks").insert({
    workspace_id: workspaceId,
    created_by: userId,
    title: parsed.data.title,
    description: parsed.data.description,
    priority: parsed.data.priority,
    due_at: dueAt?.toISOString() ?? null,
    goal_id: goalId,
    milestone_id: milestoneId,
  });
  if (error) redirect("/tasks?error=save");
  redirect("/tasks?created=1");
}

export async function updateTaskAction(formData: FormData) {
  const parsed = z.object({
    taskId: z.uuid(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(4000).default(""),
    priority: z.enum(["low", "medium", "high", "critical"]),
    dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional().or(z.literal("")),
    goalId: z.union([z.uuid(), z.literal("")]).optional(),
    milestoneId: z.union([z.uuid(), z.literal("")]).optional(),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/tasks?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: task }, { data: workspace }] = await Promise.all([
    supabase.from("tasks").select("id").eq("id", parsed.data.taskId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  if (!task || !workspace?.timezone) redirect("/tasks?error=save");
  let goalId = parsed.data.goalId || null;
  const milestoneId = parsed.data.milestoneId || null;
  if (milestoneId) {
    const { data: milestone } = await supabase.from("milestones").select("id,goal_id").eq("id", milestoneId).eq("workspace_id", workspaceId).maybeSingle();
    if (!milestone || (goalId && milestone.goal_id !== goalId)) redirect("/tasks?error=association");
    if (!goalId) goalId = milestone.goal_id;
  }
  if (goalId) {
    const { data: goal } = await supabase.from("goals").select("id").eq("id", goalId).eq("workspace_id", workspaceId).maybeSingle();
    if (!goal) redirect("/tasks?error=association");
  }
  const dueParts = parsed.data.dueAt?.split("T");
  const timeParts = dueParts?.[1]?.split(":").map(Number);
  const dueAt = dueParts && timeParts ? localDateTimeToUtc(dueParts[0], timeParts[0], workspace.timezone, timeParts[1]) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) redirect("/tasks?error=invalid");
  const { error } = await supabase.from("tasks").update({
    title: parsed.data.title,
    description: parsed.data.description,
    priority: parsed.data.priority,
    due_at: dueAt?.toISOString() ?? null,
    goal_id: goalId,
    milestone_id: milestoneId,
  }).eq("id", task.id).eq("workspace_id", workspaceId);
  if (error) redirect("/tasks?error=save");
  redirect("/tasks?updated=1");
}

export async function deleteTaskAction(formData: FormData) {
  const parsed = z.object({ taskId: z.uuid(), confirm: z.literal("yes") }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/tasks?error=delete-confirm");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("tasks").delete().eq("id", parsed.data.taskId).eq("workspace_id", workspaceId);
  if (error) redirect("/tasks?error=delete");
  redirect("/tasks?deleted=1");
}

export async function setTaskStatusAction(formData: FormData) {
  const parsed = z.object({
    taskId: z.uuid(),
    status: z.enum(["todo", "in_progress", "completed", "cancelled"]),
  }).safeParse(formObject(formData));
  if (!parsed.success) redirect("/tasks?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("tasks").update({
    status: parsed.data.status,
    completed_at: parsed.data.status === "completed" ? new Date().toISOString() : null,
  }).eq("id", parsed.data.taskId).eq("workspace_id", workspaceId);
  if (error) redirect("/tasks?error=save");
  redirect("/tasks?updated=1");
}

