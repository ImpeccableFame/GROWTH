import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { createCalendarEventAction, deleteCalendarEventAction, updateCalendarEventAction } from "@/app/actions/calendar";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { addCalendarDays, localDateInTimezone, localDateTimeToUtc, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type CalendarView = "day" | "week" | "month";
type CalendarItem = { id: string; title: string; kind: "Event" | "Task" | "Goal" | "Milestone"; startsAt: string; endsAt: string | null; allDay: boolean; href: string; description: string; event?: { id: string; event_type: "personal" | "activity" | "review"; related_goal_id: string | null; related_task_id: string | null } };
type CalendarParams = Promise<{ date?: string; view?: string; created?: string; updated?: string; deleted?: string; error?: string }>;

function isDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function weekdayIndex(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function isSabbath(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 6;
}

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function addMonths(date: string, amount: number) {
  const value = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + amount);
  return value.toISOString().slice(0, 10);
}

function dateInTimezone(instant: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function timeInTimezone(instant: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

function EventFields({ date, timezone, goalId = "", taskId = "", title = "", description = "", eventType = "personal", allDay = false, startsAt, endsAt, goals, tasks }: {
  date: string; timezone: string; goalId?: string; taskId?: string; title?: string; description?: string;
  eventType?: "personal" | "activity" | "review"; allDay?: boolean; startsAt?: string; endsAt?: string;
  goals: { id: string; title: string }[]; tasks: { id: string; title: string }[];
}) {
  return <>
    <label className="block text-[13px] font-medium">Title<input name="title" required minLength={2} maxLength={160} defaultValue={title} className="form-input" placeholder="Name this event"/></label>
    <label className="block text-[13px] font-medium">Details<textarea name="description" maxLength={2000} rows={2} defaultValue={description} className="form-input"/></label>
    <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Type<select name="eventType" defaultValue={eventType} className="form-input"><option value="personal">Personal</option><option value="activity">Activity</option><option value="review">Review</option></select></label><label className="block text-[13px] font-medium">Date<input name="eventDate" type="date" required defaultValue={startsAt ? dateInTimezone(startsAt, timezone) : date} className="form-input"/></label></div>
    <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Schedule<select name="isAllDay" defaultValue={allDay ? "true" : "false"} className="form-input"><option value="false">Choose a time</option><option value="true">All day</option></select></label><span/></div>
    <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Starts<input name="startTime" type="time" defaultValue={startsAt && !allDay ? timeInTimezone(startsAt, timezone) : "09:00"} className="form-input"/></label><label className="block text-[13px] font-medium">Ends<input name="endTime" type="time" defaultValue={endsAt && !allDay ? timeInTimezone(endsAt, timezone) : "10:00"} className="form-input"/></label></div>
    <label className="block text-[13px] font-medium">Related goal <span className="font-normal text-[var(--muted)]">(optional)</span><select name="goalId" defaultValue={goalId} className="form-input"><option value="">No related goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
    <label className="block text-[13px] font-medium">Related task <span className="font-normal text-[var(--muted)]">(optional)</span><select name="taskId" defaultValue={taskId} className="form-input"><option value="">No related task</option>{tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
  </>;
}

export default async function CalendarPage({ searchParams }: { searchParams: CalendarParams }) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: preferences, error: preferenceError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const selectedDate = isDate(params.date) ? params.date! : today;
  const view: CalendarView = params.view === "week" || params.view === "month" ? params.view : "day";

  let rangeStartDate = selectedDate;
  let rangeEndDate = addCalendarDays(selectedDate, 1);
  let gridStartDate = selectedDate;
  let gridDates = [selectedDate];
  if (view === "week") {
    rangeStartDate = addCalendarDays(selectedDate, -weekdayIndex(selectedDate));
    rangeEndDate = addCalendarDays(rangeStartDate, 7);
    gridStartDate = rangeStartDate;
    gridDates = Array.from({ length: 7 }, (_, index) => addCalendarDays(gridStartDate, index));
  } else if (view === "month") {
    const first = monthStart(selectedDate);
    gridStartDate = addCalendarDays(first, -weekdayIndex(first));
    gridDates = Array.from({ length: 42 }, (_, index) => addCalendarDays(gridStartDate, index));
    rangeStartDate = gridStartDate;
    rangeEndDate = addCalendarDays(gridStartDate, gridDates.length);
  }
  const rangeStart = localDateTimeToUtc(rangeStartDate, 0, timezone).toISOString();
  const rangeEnd = localDateTimeToUtc(rangeEndDate, 0, timezone).toISOString();
  const [{ data: savedEvents, error: eventError }, { data: tasks, error: taskError }, { data: goals, error: goalError }, { data: milestones, error: milestoneError }, { data: goalOptions, error: goalOptionsError }, { data: taskOptions, error: taskOptionsError }] = await Promise.all([
    supabase.from("calendar_events").select("id,title,description,event_type,starts_at,ends_at,is_all_day,related_goal_id,related_task_id").eq("workspace_id", workspaceId).lt("starts_at", rangeEnd).gt("ends_at", rangeStart).order("starts_at"),
    supabase.from("tasks").select("id,title,status,due_at,goal_id").eq("workspace_id", workspaceId).not("status", "eq", "cancelled").gte("due_at", rangeStart).lt("due_at", rangeEnd).order("due_at"),
    supabase.from("goals").select("id,title,deadline,status").eq("workspace_id", workspaceId).is("archived_at", null).not("status", "in", "(completed,cancelled)").gte("deadline", rangeStartDate).lt("deadline", rangeEndDate),
    supabase.from("milestones").select("id,title,target_date,goal_id,status").eq("workspace_id", workspaceId).not("status", "eq", "completed").gte("target_date", rangeStartDate).lt("target_date", rangeEndDate),
    supabase.from("goals").select("id,title").eq("workspace_id", workspaceId).is("archived_at", null).not("status", "in", "(completed,cancelled)").order("title").limit(100),
    supabase.from("tasks").select("id,title").eq("workspace_id", workspaceId).not("status", "in", "(completed,cancelled)").order("due_at", { ascending: true, nullsFirst: false }).limit(100),
  ]);
  const goalTitleById = new Map((goals ?? []).map((goal) => [goal.id, goal.title]));
  const items: CalendarItem[] = [
    ...(savedEvents ?? []).map((event) => ({ id: event.id, title: event.title, kind: "Event" as const, startsAt: event.starts_at, endsAt: event.ends_at, allDay: event.is_all_day, href: event.related_goal_id ? `/goals/${event.related_goal_id}` : "/calendar", description: event.description, event: { id: event.id, event_type: event.event_type, related_goal_id: event.related_goal_id, related_task_id: event.related_task_id } })),
    ...(tasks ?? []).flatMap((task) => task.due_at ? [{ id: task.id, title: task.title, kind: "Task" as const, startsAt: task.due_at, endsAt: null, allDay: false, href: "/tasks", description: task.status.replaceAll("_", " ") }] : []),
    ...(goals ?? []).flatMap((goal) => goal.deadline ? [{ id: goal.id, title: goal.title, kind: "Goal" as const, startsAt: localDateTimeToUtc(goal.deadline, 0, timezone).toISOString(), endsAt: null, allDay: true, href: `/goals/${goal.id}`, description: "Goal deadline" }] : []),
    ...(milestones ?? []).flatMap((milestone) => milestone.target_date ? [{ id: milestone.id, title: milestone.title, kind: "Milestone" as const, startsAt: localDateTimeToUtc(milestone.target_date, 0, timezone).toISOString(), endsAt: null, allDay: true, href: `/goals/${milestone.goal_id}`, description: goalTitleById.get(milestone.goal_id) ? `Milestone · ${goalTitleById.get(milestone.goal_id)}` : "Milestone deadline" }] : []),
  ];
  const itemsByDate = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const date = dateInTimezone(item.startsAt, timezone);
    itemsByDate.set(date, [...(itemsByDate.get(date) ?? []), item]);
  }
  for (const dayItems of itemsByDate.values()) dayItems.sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const prevDate = view === "month" ? addMonths(selectedDate, -1) : addCalendarDays(selectedDate, view === "week" ? -7 : -1);
  const nextDate = view === "month" ? addMonths(selectedDate, 1) : addCalendarDays(selectedDate, view === "week" ? 7 : 1);
  const formatHeading = view === "month"
    ? new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${monthStart(selectedDate)}T00:00:00Z`))
    : view === "week"
      ? `${new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${rangeStartDate}T00:00:00Z`))} – ${new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${addCalendarDays(rangeEndDate, -1)}T00:00:00Z`))}`
      : new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date(`${selectedDate}T00:00:00Z`));
  const viewHref = (nextView: CalendarView, date = selectedDate) => `/calendar?view=${nextView}&date=${date}`;
  const currentDayItems = itemsByDate.get(selectedDate) ?? [];
  const dataError = Boolean(profileError || preferenceError || workspaceError || eventError || taskError || goalError || milestoneError || goalOptionsError || taskOptionsError);
  const errorMessages: Record<string, string> = { invalid: "Check the event details and try again.", time: "Choose a valid time range. The end time must be later than the start.", association: "Choose related records from this workspace, with matching goals and tasks.", save: "We couldn’t save that calendar change. Refresh and try again." };

  const renderDayItems = (dayItems: CalendarItem[]) => dayItems.map((item) => <div key={`${item.kind}-${item.id}`} className={`rounded-lg border-l-[3px] px-2.5 py-2 ${item.kind === "Event" ? "border-[#9b8245] bg-[#f5f1e8]" : item.kind === "Task" ? "border-[#6f9271] bg-[#edf2eb]" : item.kind === "Goal" ? "border-[#52718a] bg-[#eef3f6]" : "border-[#9b6c60] bg-[#f8efec]"} ${item.kind === "Event" ? "text-[var(--charcoal)]" : "text-[var(--charcoal)]"}`}>
    {item.kind === "Event" ? <details><summary className="cursor-pointer list-none"><span className="block truncate text-[12px] font-semibold">{item.title}</span><span className="block text-[10px] text-[var(--muted)]">{item.allDay ? "All day" : new Intl.DateTimeFormat("en-NG", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(new Date(item.startsAt))} · Event</span></summary><p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed">{item.description || "Personal event"}</p><details className="mt-2"><summary className="cursor-pointer text-[12px] font-medium text-[var(--forest)]">Edit event</summary><form action={updateCalendarEventAction} className="mt-3 space-y-2">
      <input type="hidden" name="eventId" value={item.event!.id}/>
      <label className="block text-[12px] font-medium">Title<input name="title" required minLength={2} maxLength={160} defaultValue={item.title} className="form-input"/></label>
      <label className="block text-[12px] font-medium">Details<textarea name="description" rows={2} maxLength={2000} defaultValue={item.description} className="form-input"/></label>
      <label className="block text-[12px] font-medium">Type<select name="eventType" defaultValue={item.event!.event_type} className="form-input"><option value="personal">Personal</option><option value="activity">Activity</option><option value="review">Review</option></select></label>
      <label className="block text-[12px] font-medium">Date<input name="eventDate" type="date" required defaultValue={dateInTimezone(item.startsAt, timezone)} className="form-input"/></label>
      <label className="block text-[12px] font-medium">Schedule<select name="isAllDay" defaultValue={item.allDay ? "true" : "false"} className="form-input"><option value="false">Choose a time</option><option value="true">All day</option></select></label>
      <div className="grid grid-cols-2 gap-2"><label className="block text-[12px] font-medium">Starts<input name="startTime" type="time" defaultValue={item.allDay ? "09:00" : timeInTimezone(item.startsAt, timezone)} className="form-input"/></label><label className="block text-[12px] font-medium">Ends<input name="endTime" type="time" defaultValue={item.allDay ? "10:00" : timeInTimezone(item.endsAt!, timezone)} className="form-input"/></label></div>
      <label className="block text-[12px] font-medium">Related goal<select name="goalId" defaultValue={item.event!.related_goal_id ?? ""} className="form-input"><option value="">No related goal</option>{goalOptions?.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
      <label className="block text-[12px] font-medium">Related task<select name="taskId" defaultValue={item.event!.related_task_id ?? ""} className="form-input"><option value="">No related task</option>{taskOptions?.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
      <button className="w-full rounded-lg bg-[var(--forest)] px-3 py-2 text-[12px] font-semibold text-white">Save changes</button>
    </form><form action={deleteCalendarEventAction} className="mt-2"><input type="hidden" name="eventId" value={item.event!.id}/><button className="text-[12px] font-medium text-[#8c554b]">Delete event</button></form></details></details> : <Link href={item.href} className="block"><span className="block truncate text-[12px] font-semibold">{item.title}</span><span className="block truncate text-[10px] text-[var(--muted)]">{item.kind}{item.description ? ` · ${item.description}` : ""}</span></Link>}
  </div>);

  return <main className="growth-calendar min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    {params.created && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Calendar event saved.</p>}
    {params.updated && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Calendar event updated.</p>}
    {params.deleted && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Calendar event deleted.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.save}</p>}
    <section className="mt-9 flex flex-wrap items-end justify-between gap-4"><div><p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]"><CalendarDays size={14}/> Plan with your real commitments</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Calendar & planning</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Events, tasks and goal deadlines in one place.</p></div><span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 py-2 text-[13px] text-[var(--muted)]">{items.length} items in this view</span></section>

    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(290px,.65fr)]">
      <section className="min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><Link aria-label="Previous period" href={viewHref(view, prevDate)} className="grid size-9 place-items-center rounded-lg border border-[var(--line)] text-[var(--forest)] hover:bg-[var(--ivory)]"><ChevronLeft size={16}/></Link><Link aria-label="Next period" href={viewHref(view, nextDate)} className="grid size-9 place-items-center rounded-lg border border-[var(--line)] text-[var(--forest)] hover:bg-[var(--ivory)]"><ChevronRight size={16}/></Link><h2 className="ml-1 font-serif text-[20px] text-[var(--forest)]">{formatHeading}</h2></div><div className="flex items-center gap-2"><Link href={viewHref(view, today)} className="rounded-lg border border-[var(--line)] px-3 py-2 text-[12px] font-medium text-[var(--forest)]">Today</Link><div className="flex rounded-lg bg-[var(--ivory)] p-1">{(["day", "week", "month"] as const).map((item) => <Link key={item} href={viewHref(item)} aria-current={view === item ? "page" : undefined} className={`rounded-md px-2.5 py-1.5 text-[12px] capitalize ${view === item ? "bg-[var(--paper)] font-semibold text-[var(--forest)] shadow-sm" : "text-[var(--muted)]"}`}>{item}</Link>)}</div></div></div>

        {view === "month" ? <div className="mt-5"><div className="grid grid-cols-7 border-b border-[var(--line)] pb-2 text-center text-[11px] font-medium text-[var(--muted)]">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day}>{day}</span>)}</div><div className="grid grid-cols-7">{gridDates.map((date) => {
          const dayItems = itemsByDate.get(date) ?? [];
          const inMonth = date.slice(0, 7) === selectedDate.slice(0, 7);
          const sabbath = isSabbath(date);
          return <div key={date} className={`min-h-[92px] border-b border-r border-[var(--line)] p-1.5 sm:min-h-[118px] sm:p-2 ${sabbath && inMonth ? "bg-[var(--sabbath-tint)]" : inMonth ? "" : "bg-[var(--background)]/50"}`}><div className="flex items-center justify-between"><Link href={viewHref("day", date)} className={`mb-1 grid size-7 place-items-center rounded-full text-[12px] ${date === today ? "bg-[var(--forest)] font-semibold text-white" : date === selectedDate ? "bg-[#e7ecdf] font-semibold text-[var(--forest)]" : inMonth ? "text-[var(--charcoal)]" : "text-[var(--muted)]"}`}>{Number(date.slice(-2))}</Link>{sabbath && <span aria-label="Sabbath" title="Sabbath: a day for rest and renewal" className="mb-1 mr-1 size-1.5 rounded-full bg-[var(--sabbath-accent)] sm:size-2"/>}</div><div className="space-y-1">{dayItems.slice(0, 2).map((item) => <Link key={`${item.kind}-${item.id}`} href={item.href} className={`block truncate rounded px-1.5 py-1 text-[10px] sm:text-[11px] ${item.kind === "Event" ? "bg-[#f3eee0] text-[#6b572b]" : item.kind === "Task" ? "bg-[#edf2eb] text-[var(--forest)]" : item.kind === "Goal" ? "bg-[#eef3f6] text-[#476479]" : "bg-[#f8efec] text-[#805347]"}`}>{item.title}</Link>)}{dayItems.length > 2 && <Link href={viewHref("day", date)} className="block px-1 text-[10px] text-[var(--muted)]">+{dayItems.length - 2} more</Link>}</div></div>;
        })}</div></div> : view === "week" ? <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{gridDates.map((date) => {
          const dayItems = itemsByDate.get(date) ?? [];
          const sabbath = isSabbath(date);
          return <article key={date} className={`min-h-36 rounded-xl border p-3 ${sabbath ? "border-[var(--sabbath-line)] bg-[var(--sabbath-tint)]" : `border-[var(--line)] ${date === today ? "bg-[#f3f7ef]" : "bg-[var(--paper)]"}`}`}><div className="flex flex-wrap items-center justify-between gap-1"><Link href={viewHref("day", date)} className="text-[13px] font-semibold text-[var(--forest)]">{new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`))}</Link>{sabbath && <span className="rounded-full bg-[var(--sabbath-accent)]/15 px-2 py-1 text-[10px] font-semibold text-[var(--sabbath-foreground)]">Sabbath</span>}</div>{sabbath && <p className="mt-2 text-[11px] font-medium text-[var(--sabbath-foreground)]">A day for rest, worship &amp; renewal</p>}<div className="mt-2 space-y-2">{dayItems.length ? renderDayItems(dayItems.slice(0, 4)) : <p className="text-[12px] text-[var(--muted)]">Nothing planned</p>}{dayItems.length > 4 && <Link href={viewHref("day", date)} className="text-[11px] text-[var(--forest)]">+{dayItems.length - 4} more</Link>}</div></article>;
        })}</div> : <div className="mt-5"><div className="flex items-center gap-2 text-[13px] text-[var(--muted)]"><Clock3 size={14}/>{currentDayItems.length} {currentDayItems.length === 1 ? "item" : "items"}</div>{isSabbath(selectedDate) && <div className="mt-4 rounded-xl border border-[var(--sabbath-line)] bg-[var(--sabbath-tint)] p-4"><p className="text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--sabbath-foreground)]">Sabbath · Saturday</p><p className="mt-1 text-[13px] text-[var(--sabbath-foreground)]">Make room for rest, worship, gratitude and renewal.</p></div>}{currentDayItems.length ? <div className="mt-3 space-y-3">{currentDayItems.map((item) => <div key={`${item.kind}-${item.id}`} className="flex items-start gap-3"><div className="mt-2 size-2 shrink-0 rounded-full bg-[#9b8245]"/><div className="min-w-0 flex-1">{renderDayItems([item])}</div></div>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-8 text-center"><h3 className="font-serif text-lg text-[var(--forest)]">A little space in the day.</h3><p className="mt-2 text-[13px] text-[var(--muted)]">No tasks, deadlines or events are scheduled here.</p></div>}</div>}
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-[var(--line)] pt-4 text-[11px] text-[var(--muted)]"><span>Personal events</span><span>Tasks</span><span>Goal deadlines</span><span>Milestones</span><span className="ml-auto">Times shown in {timezone}</span></div>
      </section>

      <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><p className="text-[12px] font-semibold uppercase tracking-[.17em] text-[var(--muted)]">Make room for it</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Add an event</h2><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">Schedule personal plans and connect them to a goal or task.</p>
        <form action={createCalendarEventAction} className="mt-5 space-y-3"><EventFields date={selectedDate} timezone={timezone} goals={goalOptions ?? []} tasks={taskOptions ?? []}/><button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">Save event</button></form>
      </aside>
    </div>
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
