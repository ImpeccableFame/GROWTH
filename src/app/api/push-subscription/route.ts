import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export const runtime = "nodejs";
const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048).refine((value) => {
    const endpoint = new URL(value);
    const host = endpoint.hostname.toLowerCase();
    return endpoint.protocol === "https:" && (host === "fcm.googleapis.com" || host.endsWith(".push.services.mozilla.com") || host === "push.services.mozilla.com" || host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com"));
  }),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }),
});

export async function GET() {
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { data, error } = await supabase.from("push_subscriptions").select("id").eq("user_id", userId).eq("workspace_id", workspaceId).limit(1);
  if (error) return Response.json({ error: "Could not check notification settings." }, { status: 500 });
  return Response.json({ enabled: Boolean(data?.length) });
}

export async function POST(request: Request) {
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid push subscription." }, { status: 400 });
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("push_subscriptions").upsert({
    workspace_id: workspaceId, user_id: userId, endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth,
    expiration_time: parsed.data.expirationTime ?? null, updated_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });
  if (error) return Response.json({ error: "Could not save this device." }, { status: 500 });
  return Response.json({ enabled: true });
}

export async function DELETE(request: Request) {
  const parsed = z.object({ endpoint: subscriptionSchema.shape.endpoint }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid subscription." }, { status: 400 });
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint).eq("user_id", userId).eq("workspace_id", workspaceId);
  if (error) return Response.json({ error: "Could not remove this device." }, { status: 500 });
  return Response.json({ enabled: false });
}
