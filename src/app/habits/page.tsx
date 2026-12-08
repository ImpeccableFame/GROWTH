import { createHabitAction, logHabitAction, setHabitActiveAction } from "@/app/actions/habits";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { getActiveAnnualPlan, localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

type HabitsPageProps = { searchParams: Promise<{ created?: string; logged?: string; updated?: string; error?: string }> };
export const dynamic = "force-dynamic";

const errorMessages: Record<string,string> = {
  invalid: "Check the habit details and try again.",
  plan: "Choose a pillar from the selected annual plan.",
  goal: "Choose a goal from the same annual plan.",
  habit: "That habit is no longer active.",
  save: "We couldn’t save that change. Please try again.",
};

export default async function HabitsPage({ searchParams }: HabitsPageProps) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: preferences, error: preferenceError }, { data: plan, error: planError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  let dataError = Boolean(profileError || preferenceError || planError || workspaceError);
  const today = localDateInTimezone(timezone);
  const pillarResult = plan ? await supabase.from("pillars").select("id,name,short_code").eq("annual_plan_id", plan.id).eq("is_active", true).order("display_order") : null;
  const pillars = pillarResult?.data ?? [];
  dataError ||= Boolean(pillarResult?.error);
  const [goalResult, habitResult] = await Promise.all([
    plan ? supabase.from("goals").select("id,title").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).is("archived_at", null).order("title") : Promise.resolve({ data: [], error: null }),
    plan ? supabase.from("habits").select("*").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  const goals = goalResult.data ?? [];
  const habits = habitResult.data ?? [];
  dataError ||= Boolean(goalResult.error || habitResult.error);
  const activeHabitIds = habits?.filter((habit)=>habit.is_active).map((habit)=>habit.id) ?? [];
  const weekStartDate = new Date(`${today}T00:00:00Z`);
  const weekday = (weekStartDate.getUTCDay() + 6) % 7;
  weekStartDate.setUTCDate(weekStartDate.getUTCDate() - weekday);
  const weekStart = weekStartDate.toISOString().slice(0,10);
  const logResult = activeHabitIds.length
    ? await supabase.from("habit_logs").select("*").eq("workspace_id",workspaceId).in("habit_id",activeHabitIds).gte("logged_for",weekStart).lte("logged_for",today)
    : { data: [], error: null };
  const logs = logResult.data ?? [];
  dataError ||= Boolean(logResult.error);

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <div className="mt-10"><p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Show up in small ways</p><h1 className="mt-2 font-serif text-[32px] font-normal tracking-[-.04em] text-[var(--forest)]">Habits & activities</h1><p className="mt-2 text-[14px] text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG",{timeZone:timezone,dateStyle:"full"}).format(new Date())} · {plan?.title ?? "No active plan"}</p></div>
    {(params.created||params.logged||params.updated||params.error) && <p role={params.error?"alert":"status"} className={`mt-4 rounded-lg px-4 py-3 text-[14px] ${params.error?"bg-[#fff5f2] text-[#9a4438]":"bg-[#edf4ec] text-[#426743]"}`}>{params.error ? errorMessages[params.error] ?? errorMessages.save : params.created ? "Habit added." : params.logged ? "Check-in saved." : "Habit updated."}</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,.7fr)]">
      <section className="space-y-3">{habitResult.error ? <DataLoadNotice/> : habits?.length ? habits.map((habit)=>{
        const todayLog=logs?.find((log)=>log.habit_id===habit.id&&log.logged_for===today);
        const completedThisWeek=logs?.filter((log)=>log.habit_id===habit.id&&log.completed).length??0;
        return <article key={habit.id} className={`rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 ${habit.is_active?"":"opacity-65"}`}>
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h2 className="font-serif text-[20px] text-[var(--forest)]">{habit.title}</h2><p className="mt-1 text-[13px] text-[var(--muted)]">{pillars?.find((pillar)=>pillar.id===habit.pillar_id)?.name ?? "Pillar"} · {habit.frequency==="daily"?"Daily":`${habit.target_per_period} times each week`}</p>{habit.description&&<p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">{habit.description}</p>}</div>
            {habit.is_active ? <form action={logHabitAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="loggedFor" value={today}/><input type="hidden" name="completed" value={todayLog?.completed?"false":"true"}/><button className={`rounded-xl px-4 py-2.5 text-[13px] font-medium ${todayLog?.completed?"border border-[#cbd9ca] bg-[#edf4ec] text-[#426743]":"bg-[var(--forest)] text-white"}`}>{todayLog?.completed?"Done today · Undo":"Check in today"}</button></form>
              : <span className="rounded-full bg-[var(--ivory)] px-3 py-1.5 text-[12px] text-[var(--muted)]">Paused</span>}
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3 text-[12px] text-[var(--muted)]"><span>This week · {completedThisWeek} / {habit.target_per_period} logged</span>{habit.is_active&&<form action={setHabitActiveAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="isActive" value="false"/><button className="hover:text-[var(--forest)]">Pause habit</button></form>}{!habit.is_active&&<form action={setHabitActiveAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="isActive" value="true"/><button className="hover:text-[var(--forest)]">Resume habit</button></form>}</div>
        </article>;
      }) : <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><h2 className="font-serif text-xl text-[var(--forest)]">Consistency begins with one small rhythm.</h2><p className="mt-2 text-[14px] text-[var(--muted)]">Add a habit to start building a record of your daily activities.</p></div>}</section>
      <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><h2 className="font-serif text-xl text-[var(--forest)]">Create a habit</h2>{!plan||!pillars?.length ? <p className="mt-3 text-[14px] text-[var(--muted)]">Your annual plan and pillars must be set up first.</p> : <form action={createHabitAction} className="mt-4 space-y-3">
        <input type="hidden" name="annualPlanId" value={plan.id}/>
        <label className="block text-[13px] font-medium">Habit<input name="title" required minLength={2} maxLength={120} className="form-input" placeholder="e.g. Morning walk"/></label>
        <label className="block text-[13px] font-medium">Description<textarea name="description" rows={2} maxLength={2000} className="form-input"/></label>
        <label className="block text-[13px] font-medium">GROWTH pillar<select name="pillarId" className="form-input">{pillars.map((pillar)=><option key={pillar.id} value={pillar.id}>{pillar.short_code} · {pillar.name}</option>)}</select></label>
        <label className="block text-[13px] font-medium">Connect to a goal (optional)<select name="linkedGoalId" className="form-input"><option value="">No linked goal</option>{goals?.map((goal)=><option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
        <label className="block text-[13px] font-medium">Rhythm<select name="frequency" className="form-input"><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
        <label className="block text-[13px] font-medium">Target per day or week<input name="targetPerPeriod" type="number" min="1" max="100" step="1" defaultValue="1" className="form-input"/></label>
        <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[13px] font-semibold text-white">Save habit</button>
      </form>}</aside>
    </div>
  </div></main>;
}

