"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getActiveAnnualPlan, requireWorkspaceContext } from "@/lib/workspace-context";

export async function createPillarAction(formData: FormData) {
  const parsed = z.object({
    shortCode: z.string().trim().regex(/^[a-z0-9]{1,8}$/i),
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500),
    icon: z.string().trim().min(1).max(40),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/settings/pillars?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: plan } = await getActiveAnnualPlan(supabase, workspaceId);
  if (!plan) redirect("/settings/pillars?error=plan");
  const { error } = await supabase.rpc("create_custom_pillar", {
    target_annual_plan: plan.id,
    target_short_code: parsed.data.shortCode,
    target_name: parsed.data.name,
    target_description: parsed.data.description,
    target_icon: parsed.data.icon,
    target_color: parsed.data.color,
  });
  if (error) redirect("/settings/pillars?error=save");
  redirect("/settings/pillars?saved=1");
}

export async function updatePillarAction(formData: FormData) {
  const parsed = z.object({
    pillarId: z.uuid(),
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500),
    icon: z.string().trim().min(1).max(40),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/settings/pillars?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: plan } = await getActiveAnnualPlan(supabase, workspaceId);
  if (!plan) redirect("/settings/pillars?error=plan");
  const { error } = await supabase.from("pillars").update({
    name: parsed.data.name,
    description: parsed.data.description,
    icon: parsed.data.icon,
    color: parsed.data.color,
  }).eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id);
  if (error) redirect("/settings/pillars?error=save");
  redirect("/settings/pillars?saved=1");
}

export async function archivePillarAction(formData: FormData) {
  const parsed = z.object({ pillarId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/settings/pillars?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: goal }, { data: habit }] = await Promise.all([
    supabase.from("goals").select("id").eq("workspace_id", workspaceId).eq("pillar_id", parsed.data.pillarId).is("archived_at", null).limit(1).maybeSingle(),
    supabase.from("habits").select("id").eq("workspace_id", workspaceId).eq("pillar_id", parsed.data.pillarId).eq("is_active", true).limit(1).maybeSingle(),
  ]);
  if (goal || habit) redirect("/settings/pillars?error=in-use");

  const { error } = await supabase.from("pillars").update({ is_active: false })
    .eq("id", parsed.data.pillarId).eq("workspace_id", workspaceId);
  if (error) redirect("/settings/pillars?error=save");
  redirect("/settings/pillars?saved=1");
}

