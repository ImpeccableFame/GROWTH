import { createHabitAction, logHabitAction, setHabitActiveAction, updateHabitAction } from "@/app/actions/habits";
import Link from "next/link";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { getActiveAnnualPlan, localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

type HabitsPageProps = { searchParams: Promise<{ created?: string; logged?: string; updated?: string; showPaused?: string; error?: string }> };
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
  const firstTrackingDay = new Date(`${today}T00:00:00Z`);
  firstTrackingDay.setUTCDate(firstTrackingDay.getUTCDate() - ((firstTrackingDay.getUTCDay() + 6) % 7) - 77);
  const trackingStart = firstTrackingDay.toISOString().slice(0, 10);
  const trackingDates = Array.from({ length: 84 }, (_, index) => {
    const date = new Date(firstTrackingDay);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const habitIds = habits.map((habit) => habit.id);
  const logResult = habitIds.length
    ? await supabase.from("habit_logs").select("habit_id,logged_for,completed").eq("workspace_id",workspaceId).in("habit_id",habitIds).gte("logged_for",trackingStart).lte("logged_for",today)
    : { data: [], error: null };
  const logs = logResult.data ?? [];
  dataError ||= Boolean(logResult.error);
  const pausedCount = habits.filter((habit) => !habit.is_active).length;
  const visibleHabits = params.showPaused === "1" ? habits : habits.filter((habit) => habit.is_active);

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <div className="mt-10 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Show up in small ways</p><h1 className="mt-2 font-serif text-[32px] font-normal tracking-[-.04em] text-[var(--forest)]">Habits & activities</h1><p className="mt-2 text-[14px] text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG",{timeZone:timezone,dateStyle:"full"}).format(new Date())} · {plan?.title ?? "No active plan"}</p></div>{pausedCount > 0 && <Link href={params.showPaused === "1" ? "/habits" : "/habits?showPaused=1"} className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 text-[13px] font-medium text-[var(--forest)]">{params.showPaused === "1" ? "Hide paused habits" : `Show paused habits (${pausedCount})`}</Link>}</div>
    {(params.created||params.logged||params.updated||params.error) && <p role={params.error?"alert":"status"} className={`mt-4 rounded-lg px-4 py-3 text-[14px] ${params.error?"bg-[#fff5f2] text-[#9a4438]":"bg-[#edf4ec] text-[#426743]"}`}>{params.error ? errorMessages[params.error] ?? errorMessages.save : params.created ? "Habit added." : params.logged ? "Check-in saved." : "Habit updated."}</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,.7fr)]">
      <section className="space-y-3">{habitResult.error ? <DataLoadNotice/> : visibleHabits.length ? visibleHabits.map((habit)=>{
        const habitLogs = logs.filter((log) => log.habit_id === habit.id);
        const logByDate = new Map(habitLogs.map((log) => [log.logged_for, log]));
        const eligibleDates = trackingDates.filter((date) => date >= habit.starts_on && date <= today);
        const todayLog = logByDate.get(today);
        const completedCount = eligibleDates.filter((date) => logByDate.get(date)?.completed).length;
        const weekStarts = [...new Set(eligibleDates.map((date) => {
          const monday = new Date(`${date}T00:00:00Z`);
          monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
          return monday.toISOString().slice(0, 10);
        }))];
        const consistency = habit.frequency === "daily"
          ? Math.round(completedCount / Math.max(1, eligibleDates.length) * 100)
          : Math.round(weekStarts.reduce((sum, weekStart) => {
            const weekEnd = new Date(`${weekStart}T00:00:00Z`);
            weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
            const end = weekEnd.toISOString().slice(0, 10);
            const checked = eligibleDates.filter((date) => date >= weekStart && date <= end && logByDate.get(date)?.completed).length;
            return sum + Math.min(1, checked / Math.max(1, Number(habit.target_per_period)));
          }, 0) / Math.max(1, weekStarts.length) * 100);
        return <article key={habit.id} className={`rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 ${habit.is_active?"":"opacity-75"}`}>
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h2 className="font-serif text-[20px] text-[var(--forest)]">{habit.title}</h2><p className="mt-1 text-[13px] text-[var(--muted)]">{pillars?.find((pillar)=>pillar.id===habit.pillar_id)?.name ?? "Pillar"} · {habit.frequency==="daily"?"Daily":"Weekly target"}{habit.frequency === "weekly" ? ` · ${habit.target_per_period} times` : ""}</p>{habit.description&&<p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">{habit.description}</p>}</div>
            {habit.is_active ? <form action={logHabitAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="loggedFor" value={today}/><input type="hidden" name="completed" value={todayLog?.completed?"false":"true"}/><button className={`min-h-10 rounded-xl px-4 py-2.5 text-[13px] font-medium ${todayLog?.completed?"border border-[#cbd9ca] bg-[#edf4ec] text-[#426743]":"bg-[var(--forest)] text-white"}`}>{todayLog?.completed?"Done today · Undo":"Check in today"}</button></form>
              : <span className="rounded-full bg-[var(--ivory)] px-3 py-1.5 text-[12px] text-[var(--muted)]">Paused · history kept</span>}
          </div>
          <div className="mt-5 rounded-xl bg-[var(--background)] p-4"><div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--muted)]">Last 12 weeks</p><p className="mt-1 text-[13px] text-[var(--muted)]">{completedCount} completed {completedCount === 1 ? "check-in" : "check-ins"}</p></div><div className="text-right"><p className="font-serif text-[24px] text-[var(--forest)]">{consistency}%</p><p className="text-[11px] text-[var(--muted)]">consistency</p></div></div><div role="img" aria-label={`${habit.title}: ${consistency}% consistency over the last 12 weeks`} className="mt-3 grid w-max grid-flow-col grid-rows-7 gap-1">{trackingDates.map((date) => { const log = logByDate.get(date); const started = date >= habit.starts_on && date <= today; return <span key={date} title={`${date}: ${!started ? "not started" : log?.completed ? "completed" : log ? "missed" : "no check-in"}`} className={`size-[9px] rounded-[3px] ${!started ? "bg-transparent" : log?.completed ? "bg-[#67876a]" : log ? "bg-[#e8c2b8]" : "bg-[var(--line)]"}`}/>})}</div><div className="mt-2 flex items-center gap-3 text-[10px] text-[var(--muted)]"><span>Earlier</span><span className="size-2 rounded-sm bg-[var(--line)]"/>No check-in<span className="size-2 rounded-sm bg-[#67876a]"/>Completed<span className="size-2 rounded-sm bg-[#e8c2b8]"/>Missed</div></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3 text-[12px] text-[var(--muted)]"><span>{habit.frequency === "daily" ? `${completedCount} / ${eligibleDates.length} days` : `${consistency}% of weekly targets met`}</span><div className="flex flex-wrap items-center gap-4">{habit.is_active&&<form action={setHabitActiveAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="isActive" value="false"/><button className="hover:text-[var(--forest)]">Archive</button></form>}{!habit.is_active&&<form action={setHabitActiveAction}><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="isActive" value="true"/><button className="hover:text-[var(--forest)]">Resume</button></form>}<details><summary className="cursor-pointer font-medium text-[var(--forest)]">Edit</summary><form action={updateHabitAction} className="mt-3 grid w-[min(80vw,22rem)] max-w-[calc(100vw-3rem)] gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3 sm:w-96 sm:grid-cols-2"><input type="hidden" name="habitId" value={habit.id}/><input type="hidden" name="annualPlanId" value={habit.annual_plan_id}/><label className="text-[12px] font-medium sm:col-span-2">Habit<input name="title" required minLength={2} maxLength={120} defaultValue={habit.title} className="form-input"/></label><label className="text-[12px] font-medium sm:col-span-2">Description<textarea name="description" rows={2} maxLength={2000} defaultValue={habit.description} className="form-input"/></label><label className="text-[12px] font-medium">Pillar<select name="pillarId" defaultValue={habit.pillar_id} className="form-input">{pillars.map((pillar)=><option key={pillar.id} value={pillar.id}>{pillar.short_code} · {pillar.name}</option>)}</select></label><label className="text-[12px] font-medium">Linked goal<select name="linkedGoalId" defaultValue={habit.linked_goal_id ?? ""} className="form-input"><option value="">No linked goal</option>{goals.map((goal)=><option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label><label className="text-[12px] font-medium">Frequency<select name="frequency" defaultValue={habit.frequency} className="form-input"><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label><label className="text-[12px] font-medium">Times per period<input name="targetPerPeriod" type="number" min="1" max="100" step="1" defaultValue={habit.target_per_period} className="form-input"/></label><button className="min-h-10 rounded-lg bg-[var(--forest)] px-4 text-[12px] font-semibold text-white sm:col-span-2">Save changes</button></form></details></div></div>
        </article>;
      }) : <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><h2 className="font-serif text-xl text-[var(--forest)]">Consistency begins with one small rhythm.</h2><p className="mt-2 text-[14px] text-[var(--muted)]">{pausedCount ? "Your habits are paused. Show paused habits to resume one, or add another rhythm." : "Add a habit to start building a record of your daily activities."}</p></div>}</section>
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

