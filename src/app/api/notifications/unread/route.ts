import { requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";

export async function GET() {
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).eq("user_id", userId).is("read_at", null);
  if (error) {
    console.error("[notifications] unread count query failed", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return Response.json({ error: "Could not load notification count." }, { status: 500 });
  }
  return Response.json({ unread: count ?? 0 }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}
