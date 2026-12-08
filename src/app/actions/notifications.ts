"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export async function markNotificationReadAction(formData: FormData) {
  const parsed = z.string().uuid().safeParse(formData.get("notificationId"));
  if (!parsed.success) redirect("/notifications?error=invalid");
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data).eq("user_id", userId).eq("workspace_id", workspaceId);
  if (error) redirect("/notifications?error=save");
  revalidatePath("/notifications");
  redirect("/notifications?read=1");
}

export async function markAllNotificationsReadAction() {
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("user_id", userId).eq("workspace_id", workspaceId).is("read_at", null);
  if (error) redirect("/notifications?error=save");
  revalidatePath("/notifications");
  redirect("/notifications?read=1");
}
