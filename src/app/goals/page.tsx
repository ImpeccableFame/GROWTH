import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { createGoalAction } from "@/app/actions/goals";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { calculateGoalProgress } from "@/lib/goals/progress";
import type { Database } from "@/lib/database.types";
import { getActiveAnnualPlan, localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

type GoalsPageProps = { searchParams: Promise<{ created?: string; error?: string; archived?: string }> };

const errors: Record<string, string> = {
  invalid: "Check the form details and try again.",
  plan: "Choose a pillar from the selected annual plan.",
  target: "Numeric goals need a target greater than zero.",
  save: "We couldn’t save that goal. Please try again.",
};

export const dynamic = "force-dynamic";

export default async function GoalsPage({ searchParams }: GoalsPageProps) {
  const params = await searchParams;
  const { supabase, workspaceId, userId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: plan, error: planError }, { data: preferences, error: preferencesError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
    supabase.from("user_preferences").select("timezone").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  let dataError = Boolean(profileError || planError || preferencesError || workspaceError);
  const pillarResult = plan ? await supabase.from("pillars").select("id,name,short_code,color").eq("annual_plan_id", plan.id).eq("is_active", true).order("display_order") : null;
  const goalResult = plan ? await supabase.from("goals").select("*").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).is("archived_at", null).order("created_at", { ascending: false }) : null;
  const pillars = pillarResult?.data ?? [];
  const goals = goalResult?.data ?? [];
  dataError ||= Boolean(pillarResult?.error || goalResult?.error);

  let milestones: Database["public"]["Tables"]["milestones"]["Row"][] = [];
  let habits: Database["public"]["Tables"]["habits"]["Row"][] = [];
  let logs: Database["public"]["Tables"]["habit_logs"]["Row"][] = [];
  const goalIds = goals?.map((goal) => goal.id) ?? [];
  if (goalIds.length) {
    const { data: milestoneRows, error: milestoneError } = await supabase.from("milestones").select("*").eq("workspace_id", workspaceId).in("goal_id", goalIds);
    milestones = milestoneRows ?? [];
    const { data: habitRows, error: habitError } = await supabase.from("habits").select("*").eq("workspace_id", workspaceId).in("linked_goal_id", goalIds);
    habits = habitRows ?? [];
    dataError ||= Boolean(milestoneError || habitError);
    const habitIds = habits.map((habit) => habit.id);
    if (habitIds.length) {
      const { data: logRows, error: logError } = await supabase.from("habit_logs").select("*").eq("workspace_id", workspaceId)
        .in("habit_id", habitIds).gte("logged_for", plan?.starts_on ?? "1900-01-01");
      logs = logRows ?? [];
      dataError ||= Boolean(logError);
    }
  }

  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const milestonesByGoal = new Map<string, NonNullable<typeof milestones>>();
  for (const milestone of milestones) milestonesByGoal.set(milestone.goal_id, [...(milestonesByGoal.get(milestone.goal_id) ?? []), milestone]);
  const habitsByGoal = new Map<string, NonNullable<typeof habits>>();
  for (const habit of habits) if (habit.linked_goal_id) habitsByGoal.set(habit.linked_goal_id, [...(habitsByGoal.get(habit.linked_goal_id) ?? []), habit]);

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <WorkspaceHeader displayName={profile?.display_name}/>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Plan your year with intention</p><h1 className="mt-2 font-serif text-[32px] font-normal tracking-[-.04em] text-[var(--forest)]">Goals & objectives</h1><p className="mt-2 text-[14px] text-[var(--muted)]">{plan?.title ?? "Your annual plan"} · {goals?.length ?? 0} active goals</p></div>
          <Link href="/tasks" className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[13px] text-[var(--forest)]">Plan tasks <ArrowRight size={13}/></Link>
        </div>

        {dataError && <DataLoadNotice className="mt-5"/>}
        {(params.error || params.created || params.archived) && <div className="mt-5 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-[14px] text-[var(--muted)]" role="status">{params.error ? errors[params.error] ?? errors.save : params.created ? "Goal added to your plan." : "Goal archived."}</div>}

        <div className="mt-7 grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]">
          <section className="space-y-3">
            {goalResult?.error ? <DataLoadNotice/> : goals.length ? goals.map((goal) => {
              const pillar = pillars?.find((item) => item.id === goal.pillar_id);
              const progress = calculateGoalProgress(goal, milestonesByGoal.get(goal.id) ?? [], habitsByGoal.get(goal.id) ?? [], logs.filter((log) => habitsByGoal.get(goal.id)?.some((habit) => habit.id === log.habit_id)), today);
              return <article key={goal.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full px-2 py-1 text-[11px] font-medium" style={{backgroundColor:`${pillar?.color ?? "#173C2A"}18`,color:pillar?.color ?? "#173C2A"}}>{pillar?.name ?? "Growth pillar"}</span><span className="text-[12px] text-[var(--muted)]">{goal.priority} priority</span></div><Link href={`/goals/${goal.id}`} className="mt-3 block font-serif text-[21px] leading-tight text-[var(--forest)] hover:underline">{goal.title}</Link><p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--muted)]">{goal.description || "A meaningful step in your annual plan."}</p></div><span className="font-serif text-[21px] text-[var(--forest)]">{Math.round(progress)}%</span></div>
                <div className="mt-4 h-1 overflow-hidden rounded-full bg-[#eeece5]"><div className="h-full rounded-full bg-[#8d9f79]" style={{width:`${progress}%`}}/></div>
                <div className="mt-2 flex justify-between text-[12px] text-[var(--muted)]"><span>{goal.status.replaceAll("_"," ")}</span><span>{goal.deadline ? `Due ${goal.deadline}` : goal.measurement_type.replaceAll("_"," ")}</span></div>
              </article>;
            }) : <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><h2 className="font-serif text-xl text-[var(--forest)]">A year is shaped one intention at a time.</h2><p className="mt-2 text-[14px] text-[var(--muted)]">Your goals will show here as soon as you add the first one.</p></div>}
          </section>

          <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
            <div className="flex items-center gap-2"><Plus size={15} className="text-[#9b8245]"/><h2 className="font-serif text-xl text-[var(--forest)]">Set an intention</h2></div>
            {!plan ? <p className="mt-4 text-[14px] leading-relaxed text-[var(--muted)]">Create or activate an annual plan before adding goals.</p> : !pillars.length ? <p className="mt-4 text-[14px] leading-relaxed text-[var(--muted)]">Your plan needs an active pillar before a goal can be created.</p> :
              <form action={createGoalAction} className="mt-5 space-y-3">
                <input type="hidden" name="annualPlanId" value={plan.id}/>
                <label className="block text-[13px] font-medium">Goal title<input name="title" required minLength={2} maxLength={120} className="form-input" placeholder="What do you want to accomplish?"/></label>
                <label className="block text-[13px] font-medium">Description<textarea name="description" rows={3} maxLength={4000} className="form-input resize-y" placeholder="Why does this matter to you?"/></label>
                <label className="block text-[13px] font-medium">GROWTH pillar<select name="pillarId" required className="form-input">{pillars.map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.short_code} · {pillar.name}</option>)}</select></label>
                <label className="block text-[13px] font-medium">Measure progress with<select name="measurementType" className="form-input"><option value="milestone">Milestones</option><option value="numeric">A number</option><option value="binary">Done or not done</option><option value="habit">A habit</option><option value="qualitative">A reflection</option></select></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Target<input name="targetValue" type="number" step="any" min="0.01" className="form-input" placeholder="e.g. 12"/></label><label className="block text-[13px] font-medium">Unit<input name="measurementUnit" maxLength={40} className="form-input" placeholder="books, km…"/></label></div>
                <label className="block text-[13px] font-medium">Deadline<input name="deadline" type="date" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Priority<select name="priority" className="form-input"><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option><option value="low">Low</option></select></label>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[13px] font-semibold text-white hover:bg-[var(--forest-deep)]">Add goal</button>
              </form>}
          </aside>
        </div>
      </div>
    </main>
  );
}

