import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import type { Database } from "@/lib/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorized(request: Request, secret: string) {
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBytes = Buffer.from(secret);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !isAuthorized(request, secret)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT;
  if (!url || !serviceRoleKey) return Response.json({ error: "Notification storage is not configured." }, { status: 503 });
  const pushConfigured = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject);
  if (pushConfigured) setVapidDetails(vapidSubject!, vapidPublicKey!, vapidPrivateKey!);
  const supabase = createClient<Database>(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const now = new Date();
  const taskCutoff = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const eventCutoff = new Date(now.getTime() + 60 * 60 * 1000);
  const [{ data: tasks, error: taskError }, { data: events, error: eventError }] = await Promise.all([
    supabase.from("tasks").select("id,workspace_id,title,due_at").in("status", ["todo", "in_progress"]).not("due_at", "is", null).gt("due_at", now.toISOString()).lte("due_at", taskCutoff.toISOString()),
    supabase.from("calendar_events").select("id,workspace_id,title,starts_at").gt("starts_at", now.toISOString()).lte("starts_at", eventCutoff.toISOString()),
  ]);
  if (taskError || eventError) return Response.json({ error: "Could not find upcoming reminders." }, { status: 500 });

  const candidateReminders = [
    ...(tasks ?? []).map((task) => ({ workspace_id: task.workspace_id, notification_type: "task_due" as const, title: "Task due soon", body: `${task.title} is due within 24 hours.`, href: "/tasks", dedupe_key: `task:${task.id}:${task.due_at}`, scheduled_for: task.due_at! })),
    ...(events ?? []).map((event) => ({ workspace_id: event.workspace_id, notification_type: "event_upcoming" as const, title: "Calendar event soon", body: `${event.title} starts within an hour.`, href: "/calendar", dedupe_key: `event:${event.id}:${event.starts_at}`, scheduled_for: event.starts_at })),
  ];
  const workspaceIds = [...new Set(candidateReminders.map((item) => item.workspace_id))];
  if (!workspaceIds.length) return Response.json({ created: 0, pushed: 0 });
  const { data: members, error: memberError } = await supabase.from("workspace_members").select("workspace_id,user_id").in("workspace_id", workspaceIds);
  if (memberError) return Response.json({ error: "Could not find notification recipients." }, { status: 500 });
  const memberIdsByWorkspace = new Map<string, string[]>();
  for (const member of members ?? []) memberIdsByWorkspace.set(member.workspace_id, [...(memberIdsByWorkspace.get(member.workspace_id) ?? []), member.user_id]);
  const notificationRows = candidateReminders.flatMap((reminder) => (memberIdsByWorkspace.get(reminder.workspace_id) ?? []).map((user_id) => ({ ...reminder, user_id })));
  if (!notificationRows.length) return Response.json({ created: 0, pushed: 0 });
  const { data: createdNotifications, error: insertError } = await supabase.from("notifications").upsert(notificationRows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }).select("id,user_id,notification_type,title,body,href,dedupe_key");
  if (insertError) return Response.json({ error: "Could not save reminders." }, { status: 500 });
  const recipientIds = [...new Set((createdNotifications ?? []).map((item) => item.user_id))];
  if (!recipientIds.length) return Response.json({ created: 0, pushed: 0 });
  if (!pushConfigured) return Response.json({ created: createdNotifications?.length ?? 0, pushed: 0 });
  const { data: subscriptions, error: subscriptionError } = await supabase.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth").in("user_id", recipientIds);
  if (subscriptionError) return Response.json({ error: "Could not load push devices." }, { status: 500 });
  const notificationsByUser = new Map<string, typeof createdNotifications>();
  for (const notification of createdNotifications ?? []) notificationsByUser.set(notification.user_id, [...(notificationsByUser.get(notification.user_id) ?? []), notification]);

  let pushed = 0;
  const expiredSubscriptions: string[] = [];
  await Promise.all((subscriptions ?? []).flatMap((subscription) => (notificationsByUser.get(subscription.user_id) ?? []).map(async (notification) => {
    try {
      await sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify({
        title: notification.title,
        body: notification.notification_type === "task_due" ? "You have a task due soon. Open GROWTH to see the details." : "You have a calendar event soon. Open GROWTH to see the details.",
        url: notification.href,
        tag: notification.dedupe_key,
      }));
      pushed += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) expiredSubscriptions.push(subscription.id);
    }
  })));
  if (expiredSubscriptions.length) await supabase.from("push_subscriptions").delete().in("id", [...new Set(expiredSubscriptions)]);
  return Response.json({ created: createdNotifications?.length ?? 0, pushed });
}
