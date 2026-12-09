import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/notifications";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type Params = Promise<{ read?: string; error?: string }>;

function upcomingReminderWindow() {
  const now = new Date();
  return {
    now: now.toISOString(),
    tasksThrough: new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    eventsThrough: new Date(now.getTime() + 26 * 60 * 60 * 1000).toISOString(),
  };
}

export default async function NotificationsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const reminderWindow = upcomingReminderWindow();
  const [{ data: profile }, { data: tasks, error: taskError }, { data: events, error: eventError }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("tasks").select("id,title,due_at").in("status", ["todo", "in_progress"]).not("due_at", "is", null).gt("due_at", reminderWindow.now).lte("due_at", reminderWindow.tasksThrough),
    supabase.from("calendar_events").select("id,title,starts_at").gt("starts_at", reminderWindow.now).lte("starts_at", reminderWindow.eventsThrough),
  ]);
  const reminderRows = [
    ...(tasks ?? []).map((task) => ({ workspace_id: workspaceId, user_id: userId, notification_type: "task_due" as const, title: "Task due soon", body: `${task.title} is coming up in the next two days.`, href: "/tasks", dedupe_key: `task:${task.id}:${task.due_at}`, scheduled_for: task.due_at! })),
    ...(events ?? []).map((event) => ({ workspace_id: workspaceId, user_id: userId, notification_type: "event_upcoming" as const, title: "Calendar event soon", body: `${event.title} is coming up within a day.`, href: "/calendar", dedupe_key: `event:${event.id}:${event.starts_at}`, scheduled_for: event.starts_at })),
  ];
  const { error: syncError } = reminderRows.length
    ? await supabase.from("notifications").upsert(reminderRows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
    : { error: null };
  const { data: notifications, error: notificationError } = await supabase.from("notifications")
    .select("id,notification_type,title,body,href,scheduled_for,read_at,created_at")
    .eq("workspace_id", workspaceId).eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  const error = Boolean(taskError || eventError || syncError || notificationError);
  const unread = notifications?.filter((item) => !item.read_at).length ?? 0;
  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-4xl">
    <WorkspaceHeader displayName={profile?.display_name}/>{error && <DataLoadNotice className="mt-5"/>}
    {params.read && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-sm text-[#426743]">Notification marked as read.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-sm text-[#8a382e]">We couldn’t update that notification. Please try again.</p>}
    <section className="mt-9 flex flex-wrap items-end justify-between gap-4"><div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.19em] text-[#8b7137]"><Bell size={14}/> Stay in the loop</p><h1 className="mt-2 font-serif text-4xl tracking-[-.04em] text-[var(--forest)]">Notifications</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Reminders and updates for your personal growth space.</p></div>{unread > 0 && <form action={markAllNotificationsReadAction}><button className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 text-sm font-semibold text-[var(--forest)]"><CheckCheck size={16}/> Mark all read</button></form>}</section>
    <section className="mt-6 space-y-3">{notifications?.length ? notifications.map((notification) => <article key={notification.id} className={`rounded-2xl border p-4 sm:p-5 ${notification.read_at ? "border-[var(--line)] bg-[var(--paper)]" : "border-[var(--sabbath-line)] bg-[var(--paper)] shadow-sm"}`}><div className="flex items-start gap-3"><span className={`mt-1 grid size-9 shrink-0 place-items-center rounded-xl ${notification.read_at ? "bg-[var(--ivory)] text-[var(--muted)]" : "bg-[var(--sabbath-tint)] text-[var(--sabbath-foreground)]"}`}><Bell size={17}/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-[var(--charcoal)]">{notification.title}</h2>{!notification.read_at && <span className="rounded-full bg-[var(--sabbath-tint)] px-2 py-1 text-[11px] font-semibold text-[var(--sabbath-foreground)]">New</span>}</div><p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{notification.body}</p><p className="mt-2 text-xs text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(notification.created_at))}</p><div className="mt-3 flex flex-wrap gap-3">{notification.href.startsWith("/") && <Link href={notification.href} className="inline-flex min-h-10 items-center rounded-lg bg-[var(--forest)] px-3 text-xs font-semibold text-white">Open</Link>}{!notification.read_at && <form action={markNotificationReadAction}><input type="hidden" name="notificationId" value={notification.id}/><button className="min-h-10 px-2 text-xs font-semibold text-[var(--muted)]">Mark read</button></form>}</div></div></div></article>) : <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--ivory)] text-[var(--muted)]"><Bell size={21}/></span><h2 className="mt-4 font-serif text-xl text-[var(--forest)]">You’re all caught up</h2><p className="mt-2 text-sm text-[var(--muted)]">When a task or calendar event is coming up, its reminder will appear here.</p></div>}</section>
  </div></main>;
}
