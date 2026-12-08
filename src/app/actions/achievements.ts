"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

const achievementSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  achievementType: z.enum(["personal", "career", "learning", "health", "financial", "spiritual", "other"]),
  achievedOn: z.union([z.iso.date(), z.literal("")]).optional(),
  pillarId: z.union([z.uuid(), z.literal("")]).optional(),
  goalId: z.union([z.uuid(), z.literal("")]).optional(),
  notes: z.string().trim().max(3000).default(""),
});

export async function createAchievementAction(formData: FormData) {
  const parsed = achievementSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/achievements?error=invalid");

  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  let pillarId: string | null = null;
  let goalId: string | null = null;

  if (parsed.data.pillarId) {
    const { data: pillar, error } = await supabase.from("pillars").select("id").eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId).maybeSingle();
    if (error) redirect("/achievements?error=save");
    if (!pillar) redirect("/achievements?error=association");
    pillarId = pillar.id;
  }

  if (parsed.data.goalId) {
    const { data: goal, error } = await supabase.from("goals").select("id,pillar_id").eq("id", parsed.data.goalId).eq("workspace_id", workspaceId).maybeSingle();
    if (error) redirect("/achievements?error=save");
    if (!goal) redirect("/achievements?error=association");
    if (pillarId && pillarId !== goal.pillar_id) redirect("/achievements?error=association");
    goalId = goal.id;
    pillarId = goal.pillar_id;
  }

  let achievedOn = parsed.data.achievedOn || "";
  if (!achievedOn) {
    const [{ data: preferences }, { data: workspace }] = await Promise.all([
      supabase.from("user_preferences").select("timezone").maybeSingle(),
      supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
    ]);
    achievedOn = localDateInTimezone(preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos");
  }

  const { error } = await supabase.from("achievements").insert({
    workspace_id: workspaceId,
    created_by: userId,
    title: parsed.data.title,
    description: parsed.data.description,
    achievement_type: parsed.data.achievementType,
    achieved_on: achievedOn,
    pillar_id: pillarId,
    related_goal_id: goalId,
    notes: parsed.data.notes,
  });
  if (error) redirect("/achievements?error=save");
  redirect("/achievements?created=1");
}
