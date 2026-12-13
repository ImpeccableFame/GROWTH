import Link from "next/link";
import { notFound } from "next/navigation";
import { addMilestoneAction, archiveGoalAction, setGoalStatusAction, toggleMilestoneAction, updateGoalAction, updateGoalProgressAction, updateQualitativeProgressAction } from "@/app/actions/goals";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { calculateGoalProgress } from "@/lib/goals/progress";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

type GoalDetailProps = { params: Promise<{ id: string }>; searchParams: Promise<{ updated?: string; edited?: string; milestone?: string }> };
export const dynamic = "force-dynamic";

export default async function GoalDetailPage({ params, searchParams }: GoalDetailProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: goal, error: goalError } = await supabase.from("goals").select("*").eq("id", id).eq("workspace_id", workspaceId).is("archived_at", null).maybeSingle();
  if (goalError) return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10"><div className="mx-auto max-w-5xl"><WorkspaceHeader/><DataLoadNotice className="mt-6"/></div></main>;
  if (!goal) notFound();

  const [{ data: profile, error: profileError }, { data: milestones, error: milestoneError }, { data: tasks, error: taskError }, { data: pillar, error: pillarError }, { data: habits, error: habitError }, { data: workspace, error: workspaceError }, { data: editPillars }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("milestones").select("*").eq("goal_id", id).eq("workspace_id", workspaceId).order("sort_order"),
    supabase.from("tasks").select("id,title,status,due_at").eq("goal_id", id).eq("workspace_id", workspaceId).order("due_at"),
    supabase.from("pillars").select("name,color").eq("id", goal.pillar_id).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("habits").select("*").eq("linked_goal_id", id).eq("workspace_id", workspaceId),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
    supabase.from("pillars").select("id,name,short_code").eq("annual_plan_id", goal.annual_plan_id).eq("is_active", true).order("display_order"),
  ]);
  const habitIds = habits?.map((habit) => habit.id) ?? [];
  const { data: logs, error: logError } = habitIds.length
    ? await supabase.from("habit_logs").select("*").eq("workspace_id", workspaceId).in("habit_id", habitIds)
    : { data: [], error: null };
  const dataError = Boolean(profileError || milestoneError || taskError || pillarError || habitError || workspaceError || logError);
  const today = localDateInTimezone(workspace?.timezone ?? "Africa/Lagos");
  const progress = calculateGoalProgress(goal, milestones ?? [], habits ?? [], logs ?? [], today);

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-5xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <div className="mt-8 text-[13px] text-[var(--muted)]"><Link href="/goals" className="text-[var(--forest)] hover:underline">Goals</Link> / {goal.title}</div>
    {query.updated && <p role="status" className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]">Your progress was saved.</p>}
    {query.edited && <p role="status" className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]">Goal details were updated.</p>}
    {query.milestone && <p role="status" className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]">Milestone updated.</p>}
    <section className="mt-6 rounded-[22px] bg-[var(--forest)] p-7 text-white sm:p-9">
      <span className="rounded-full px-2.5 py-1 text-[12px]" style={{backgroundColor:`${pillar?.color ?? "#D8B965"}35`,color:"#fff"}}>{pillar?.name ?? "GROWTH pillar"}</span>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4"><div><h1 className="font-serif text-[30px] font-normal tracking-[-.035em] sm:text-[38px]">{goal.title}</h1><p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-white/65">{goal.description}</p></div><div className="text-right"><div className="font-serif text-[34px]">{Math.round(progress)}%</div><div className="text-[11px] uppercase tracking-[.18em] text-white/55">Progress</div></div></div>
      <div className="mt-5 h-1 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[var(--gold)]" style={{width:`${progress}%`}}/></div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-[12px] text-white/65"><span>{goal.status.replaceAll("_"," ")} · {goal.priority} priority</span><span>{goal.deadline ? `Deadline ${goal.deadline}` : "No deadline set"}</span></div>
    </section>

    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
        <div className="flex items-center justify-between"><h2 className="font-serif text-xl text-[var(--forest)]">Milestones</h2><span className="text-[13px] text-[var(--muted)]">{milestones?.filter((item)=>item.status==="completed").length ?? 0} / {milestones?.length ?? 0} complete</span></div>
        <div className="mt-4 space-y-2">{milestones?.length ? milestones.map((item) => <div key={item.id} className="flex items-center gap-3 rounded-xl border border-[var(--line)] p-3"><form action={toggleMilestoneAction}><input type="hidden" name="goalId" value={id}/><input type="hidden" name="milestoneId" value={item.id}/><input type="hidden" name="completed" value={item.status === "completed" ? "false" : "true"}/><button aria-label={item.status === "completed" ? "Reopen milestone" : "Complete milestone"} className={`grid size-5 place-items-center rounded-full border ${item.status === "completed" ? "border-[#73916e] bg-[#73916e] text-white" : "border-[var(--line)]"}`}>{item.status === "completed" ? "✓" : ""}</button></form><div className="min-w-0 flex-1"><div className={`text-[14px] ${item.status==="completed" ? "text-[var(--muted)] line-through" : "font-medium"}`}>{item.title}</div>{item.target_date && <div className="mt-1 text-[12px] text-[var(--muted)]">Target {item.target_date}</div>}</div></div>) : <p className="text-[14px] text-[var(--muted)]">Add milestones to make this goal easier to act on.</p>}</div>
        {goal.measurement_type === "milestone" && <form action={addMilestoneAction} className="mt-4 grid gap-2 border-t border-[var(--line)] pt-4 sm:grid-cols-[1fr_auto]"><input type="hidden" name="goalId" value={id}/><input name="title" required minLength={2} maxLength={120} className="form-input" placeholder="Name the next milestone"/><button className="rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] text-white">Add milestone</button><label className="text-[12px] text-[var(--muted)] sm:col-span-2">Target date <input name="targetDate" type="date" className="form-input mt-1"/></label><textarea name="description" className="form-input sm:col-span-2" placeholder="Optional detail" rows={2}/></form>}
        {tasks?.length ? <div className="mt-6 border-t border-[var(--line)] pt-4"><h3 className="text-[13px] font-semibold">Related tasks</h3><ul className="mt-2 space-y-2">{tasks.map((task)=><li key={task.id} className="flex justify-between gap-3 text-[13px]"><span>{task.title}</span><span className="text-[var(--muted)]">{task.status.replaceAll("_"," ")}</span></li>)}</ul><Link href="/tasks" className="mt-3 inline-block text-[13px] text-[var(--forest)]">Open task list →</Link></div> : null}
      </section>

      <aside className="space-y-4">
        <details className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><summary className="cursor-pointer font-serif text-xl text-[var(--forest)]">Edit goal details</summary><form action={updateGoalAction} className="mt-4 space-y-3"><input type="hidden" name="goalId" value={id}/><input type="hidden" name="annualPlanId" value={goal.annual_plan_id}/><label className="block text-[13px] font-medium">Goal title<input name="title" required minLength={2} maxLength={120} defaultValue={goal.title} className="form-input"/></label><label className="block text-[13px] font-medium">Description<textarea name="description" maxLength={4000} rows={3} defaultValue={goal.description} className="form-input"/></label><label className="block text-[13px] font-medium">Pillar<select name="pillarId" required defaultValue={goal.pillar_id} className="form-input">{editPillars?.map((item)=><option key={item.id} value={item.id}>{item.short_code} · {item.name}</option>)}</select></label><label className="block text-[13px] font-medium">Measure progress with<select name="measurementType" defaultValue={goal.measurement_type} className="form-input"><option value="milestone">Milestones</option><option value="numeric">A number</option><option value="binary">Done or not done</option><option value="habit">A habit</option><option value="qualitative">A reflection</option></select></label><div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Target<input name="targetValue" type="number" step="any" min="0.01" defaultValue={goal.target_value ?? ""} className="form-input"/></label><label className="block text-[13px] font-medium">Unit<input name="measurementUnit" maxLength={40} defaultValue={goal.measurement_unit ?? ""} className="form-input"/></label></div><label className="block text-[13px] font-medium">Deadline<input name="deadline" type="date" defaultValue={goal.deadline ?? ""} className="form-input"/></label><label className="block text-[13px] font-medium">Priority<select name="priority" defaultValue={goal.priority} className="form-input"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label><button className="w-full rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] font-semibold text-white">Save goal</button></form></details>
        {goal.measurement_type === "numeric" && <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><h2 className="font-serif text-xl text-[var(--forest)]">Update the number</h2><p className="mt-1 text-[13px] text-[var(--muted)]">Current: {goal.current_value ?? 0} {goal.measurement_unit ?? ""} · Target: {goal.target_value} {goal.measurement_unit ?? ""}</p><form action={updateGoalProgressAction} className="mt-4 space-y-3"><input type="hidden" name="goalId" value={id}/><label className="block text-[13px]">Current value<input name="currentValue" required type="number" step="any" min="0" defaultValue={goal.current_value ?? 0} className="form-input"/></label><button className="w-full rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] text-white">Save progress</button></form></section>}
        {goal.measurement_type === "qualitative" && <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><h2 className="font-serif text-xl text-[var(--forest)]">Reflect on progress</h2><form action={updateQualitativeProgressAction} className="mt-4 space-y-3"><input type="hidden" name="goalId" value={id}/><label className="block text-[13px]">Progress · {goal.manual_progress ?? 0}%<input name="progress" type="range" min="0" max="100" defaultValue={goal.manual_progress ?? 0} className="mt-2 w-full accent-[#52765c]"/></label><label className="block text-[13px]">What changed?<textarea name="note" required maxLength={2000} rows={3} className="form-input" defaultValue={goal.progress_note ?? ""}/></label><button className="w-full rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] text-white">Save reflection</button></form></section>}
        {goal.measurement_type === "binary" && <form action={setGoalStatusAction} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><h2 className="font-serif text-xl text-[var(--forest)]">Completion</h2><input type="hidden" name="goalId" value={id}/><input type="hidden" name="status" value={goal.status === "completed" ? "in_progress" : "completed"}/><button className="mt-4 w-full rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] text-white">{goal.status === "completed" ? "Reopen goal" : "Mark goal complete"}</button></form>}
        <form action={setGoalStatusAction} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><input type="hidden" name="goalId" value={id}/><label className="block text-[13px] font-medium">Goal status<select name="status" defaultValue={goal.status} className="form-input"><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="on_hold">On hold</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label><button className="mt-3 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-[13px]">Update status</button></form>
        <form action={archiveGoalAction} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><input type="hidden" name="goalId" value={id}/><p className="text-[13px] text-[var(--muted)]">Keep this goal in your history without showing it in your active list.</p><button className="mt-3 text-[13px] font-medium text-[#8c554b]">Archive goal</button></form>
      </aside>
    </div>
  </div></main>;
}

