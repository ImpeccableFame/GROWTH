import { createTaskAction, setTaskStatusAction } from "@/app/actions/tasks";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { addCalendarDays, localDateInTimezone, localDateTimeToUtc, requireWorkspaceContext } from "@/lib/workspace-context";

type TasksPageProps = { searchParams: Promise<{ view?: string; created?: string; updated?: string; error?: string }> };
const views = ["today", "upcoming", "overdue", "completed", "all"] as const;
type TaskView = typeof views[number];

export const dynamic = "force-dynamic";

export default async function TasksPage({ searchParams }: TasksPageProps) {
  const params = await searchParams;
  const view: TaskView = views.includes(params.view as TaskView) ? params.view as TaskView : "today";
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: tasks, error: taskError }, { data: goals, error: goalError }, { data: milestones, error: milestoneError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("tasks").select("id,title,description,status,priority,due_at,goal_id").eq("workspace_id", workspaceId).order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("goals").select("id,title").eq("workspace_id", workspaceId).is("archived_at", null).order("title"),
    supabase.from("milestones").select("id,title,goal_id").eq("workspace_id", workspaceId).neq("status", "completed").order("target_date"),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const startToday = localDateTimeToUtc(today, 0, timezone).toISOString();
  const startTomorrow = localDateTimeToUtc(addCalendarDays(today, 1), 0, timezone).toISOString();
  const dataError = Boolean(profileError || taskError || goalError || milestoneError || workspaceError);
  const visibleTasks = (tasks ?? []).filter((task) => {
    if (view === "all") return true;
    if (view === "completed") return task.status === "completed";
    if (!task.due_at || task.status === "completed" || task.status === "cancelled") return false;
    if (view === "today") return task.due_at >= startToday && task.due_at < startTomorrow;
    if (view === "upcoming") return task.due_at >= startTomorrow;
    return task.due_at < startToday;
  });

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <div className="mt-10"><p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Small steps, kept visible</p><h1 className="mt-2 font-serif text-[32px] font-normal tracking-[-.04em] text-[var(--forest)]">Tasks & daily actions</h1></div>
    {params.created && <p className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]" role="status">Task added.</p>}
    {params.updated && <p className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]" role="status">Task updated.</p>}
    {params.error && <p className="mt-4 rounded-lg bg-[#fff5f2] px-4 py-3 text-[14px] text-[#9a4438]" role="alert">We couldn’t save the task. Check the details and try again.</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,.7fr)]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
        <nav className="flex flex-wrap gap-2 border-b border-[var(--line)] pb-4">{views.map((item)=><a key={item} href={item === "today" ? "/tasks" : `/tasks?view=${item}`} className={`rounded-full px-3 py-1.5 text-[12px] capitalize ${view===item ? "bg-[var(--forest)] text-white" : "bg-[var(--ivory)] text-[var(--muted)]"}`}>{item}</a>)}</nav>
        <div className="mt-4 space-y-2">{taskError ? <DataLoadNotice/> : visibleTasks.length ? visibleTasks.map((task)=><article key={task.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] p-3"><form action={setTaskStatusAction}><input type="hidden" name="taskId" value={task.id}/><input type="hidden" name="status" value={task.status==="completed" ? "todo" : "completed"}/><button aria-label={task.status==="completed" ? "Reopen task" : "Complete task"} className={`grid size-5 place-items-center rounded-md border text-[14px] ${task.status==="completed" ? "border-[#73916e] bg-[#73916e] text-white" : "border-[var(--line)]"}`}>{task.status==="completed"?"✓":""}</button></form><div className="min-w-0 flex-1"><div className={`text-[14px] ${task.status==="completed" ? "text-[var(--muted)] line-through" : "font-medium"}`}>{task.title}</div><div className="mt-1 text-[12px] text-[var(--muted)]">{task.priority} priority{task.goal_id ? ` · ${goals?.find((goal)=>goal.id===task.goal_id)?.title ?? "Goal"}` : ""}</div></div><span className="text-[12px] text-[var(--muted)]">{task.due_at ? new Date(task.due_at).toLocaleString("en-NG",{timeZone:timezone,dateStyle:"medium",timeStyle:"short"}) : "No due date"}</span></article>) : <div className="py-10 text-center text-[14px] text-[var(--muted)]">Nothing in this view yet. A clear space to focus.</div>}</div>
      </section>
      <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><h2 className="font-serif text-xl text-[var(--forest)]">Add a task</h2><form action={createTaskAction} className="mt-4 space-y-3">
        <label className="block text-[13px] font-medium">Task title<input name="title" required minLength={2} maxLength={160} className="form-input" placeholder="What’s the next step?"/></label>
        <label className="block text-[13px] font-medium">Description<textarea name="description" maxLength={4000} rows={2} className="form-input"/></label>
        <label className="block text-[13px] font-medium">Connect to a goal<select name="goalId" className="form-input"><option value="">Independent task</option>{goals?.map((goal)=><option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
        <label className="block text-[13px] font-medium">Connect to a milestone (optional)<select name="milestoneId" className="form-input"><option value="">No milestone</option>{milestones?.map((milestone)=><option key={milestone.id} value={milestone.id}>{milestone.title}</option>)}</select></label>
        <label className="block text-[13px] font-medium">Priority<select name="priority" className="form-input"><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option><option value="low">Low</option></select></label>
        <label className="block text-[13px] font-medium">Due date and time<input name="dueAt" type="datetime-local" className="form-input"/></label>
        <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[13px] font-semibold text-white">Add task</button>
      </form></aside>
    </div>
  </div></main>;
}

