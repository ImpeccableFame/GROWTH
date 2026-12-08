"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { addCalendarDays, localDateTimeToUtc, requireWorkspaceContext } from "@/lib/workspace-context";

const eventSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  eventType: z.enum(["personal", "activity", "review"]),
  eventDate: z.iso.date(),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).or(z.literal("")),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).or(z.literal("")),
  isAllDay: z.enum(["true", "false"]),
  goalId: z.union([z.uuid(), z.literal("")]).optional(),
  taskId: z.union([z.uuid(), z.literal("")]).optional(),
});

function getEvent(formData: FormData) {
  return eventSchema.safeParse(Object.fromEntries(formData));
}

async function eventTimezone(supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>, workspaceId: string) {
  const [{ data: preferences }, { data: workspace }] = await Promise.all([
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  return preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
}

async function saveEvent(formData: FormData, eventId?: string) {
  const parsed = getEvent(formData);
  if (!parsed.success) redirect("/calendar?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const timezone = await eventTimezone(supabase, workspaceId);
  const allDay = parsed.data.isAllDay === "true";
  if (!allDay && (!parsed.data.startTime || !parsed.data.endTime || parsed.data.endTime <= parsed.data.startTime)) redirect("/calendar?error=time");

  let relatedGoalId: string | null = null;
  let relatedTaskId: string | null = null;
  if (parsed.data.goalId) {
    const { data: goal, error } = await supabase.from("goals").select("id").eq("id", parsed.data.goalId).eq("workspace_id", workspaceId).maybeSingle();
    if (error) redirect("/calendar?error=save");
    if (!goal) redirect("/calendar?error=association");
    relatedGoalId = goal.id;
  }
  if (parsed.data.taskId) {
    const { data: task, error } = await supabase.from("tasks").select("id,goal_id").eq("id", parsed.data.taskId).eq("workspace_id", workspaceId).maybeSingle();
    if (error) redirect("/calendar?error=save");
    if (!task || (relatedGoalId && task.goal_id && task.goal_id !== relatedGoalId)) redirect("/calendar?error=association");
    relatedTaskId = task.id;
    if (!relatedGoalId && task.goal_id) relatedGoalId = task.goal_id;
  }

  const startsAt = allDay
    ? localDateTimeToUtc(parsed.data.eventDate, 0, timezone)
    : localDateTimeToUtc(parsed.data.eventDate, Number(parsed.data.startTime.slice(0, 2)), timezone, Number(parsed.data.startTime.slice(3, 5)));
  const endsAt = allDay
    ? localDateTimeToUtc(addCalendarDays(parsed.data.eventDate, 1), 0, timezone)
    : localDateTimeToUtc(parsed.data.eventDate, Number(parsed.data.endTime.slice(0, 2)), timezone, Number(parsed.data.endTime.slice(3, 5)));
  if (endsAt <= startsAt) redirect("/calendar?error=time");

  const values = {
    title: parsed.data.title,
    description: parsed.data.description,
    event_type: parsed.data.eventType,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    is_all_day: allDay,
    related_goal_id: relatedGoalId,
    related_task_id: relatedTaskId,
  };
  const result = eventId
    ? await supabase.from("calendar_events").update(values).eq("id", eventId).eq("workspace_id", workspaceId).select("id").maybeSingle()
    : await supabase.from("calendar_events").insert({ ...values, workspace_id: workspaceId, created_by: userId }).select("id").maybeSingle();
  if (result.error || !result.data) redirect("/calendar?error=save");
  redirect(`/calendar?date=${parsed.data.eventDate}&view=day&${eventId ? "updated" : "created"}=1`);
}

export async function createCalendarEventAction(formData: FormData) {
  await saveEvent(formData);
}

export async function updateCalendarEventAction(formData: FormData) {
  const eventId = z.uuid().safeParse(formData.get("eventId"));
  if (!eventId.success) redirect("/calendar?error=invalid");
  await saveEvent(formData, eventId.data);
}

export async function deleteCalendarEventAction(formData: FormData) {
  const eventId = z.uuid().safeParse(formData.get("eventId"));
  if (!eventId.success) redirect("/calendar?error=invalid");
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.from("calendar_events").delete().eq("id", eventId.data).eq("workspace_id", workspaceId).select("id").maybeSingle();
  if (error || !data) redirect("/calendar?error=save");
  redirect("/calendar?deleted=1");
}
