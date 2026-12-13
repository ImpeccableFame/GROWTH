import Link from "next/link";
import { ArrowRight, CalendarCheck, CheckCircle2, Landmark, Target, Waypoints } from "lucide-react";
import { WorkspaceHeader } from "@/components/workspace-header";
import { addCalendarDays, getActiveAnnualPlan, greetingInTimezone, localDateInTimezone, localDateTimeToUtc, requireWorkspaceContext } from "@/lib/workspace-context";

type DashboardPillar = { id: string; short_code: string; name: string; description: string; color: string; display_order: number };

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: plan, error: planError }, { data: preferences, error: preferenceError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const tomorrow = addCalendarDays(today, 1);
  const todayStart = localDateTimeToUtc(today, 0, timezone).toISOString();
  const tomorrowStart = localDateTimeToUtc(tomorrow, 0, timezone).toISOString();
  const dashboardErrors = [profileError, planError, preferenceError, workspaceError].filter(Boolean);

  let pillars: DashboardPillar[] = [];
  let goalCount = 0;
  let habitCount = 0;
  let activeHabitIds: string[] = [];
  let completedHabitToday = 0;
  let completedHabitWeek = 0;
  let habitLogError = false;
  let pillarError = false;
  let goalError = false;
  let habitError = false;
  let goalsByPillar = new Map<string, number>();
  let habitsByPillar = new Map<string, number>();
  if (plan) {
    const [pillarResult, goalResult, habitResult] = await Promise.all([
      supabase.from("pillars").select("id,short_code,name,description,color,display_order").eq("annual_plan_id", plan.id).eq("is_active", true).order("display_order"),
      supabase.from("goals").select("id,pillar_id").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).is("archived_at", null).not("status", "in", "(completed,cancelled)"),
      supabase.from("habits").select("id,pillar_id").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).eq("is_active", true),
    ]);
    pillars = pillarResult.data ?? [];
    goalCount = goalResult.data?.length ?? 0;
    habitCount = habitResult.data?.length ?? 0;
    activeHabitIds = (habitResult.data ?? []).map((habit) => habit.id);
    goalsByPillar = new Map((goalResult.data ?? []).map((goal) => [goal.pillar_id, (goalsByPillar.get(goal.pillar_id) ?? 0) + 1]));
    habitsByPillar = new Map((habitResult.data ?? []).map((habit) => [habit.pillar_id, (habitsByPillar.get(habit.pillar_id) ?? 0) + 1]));
    pillarError = Boolean(pillarResult.error);
    goalError = Boolean(goalResult.error);
    habitError = Boolean(habitResult.error);
    dashboardErrors.push(pillarResult.error, goalResult.error, habitResult.error);
  }

  if (activeHabitIds.length) {
    const monday = new Date(`${today}T00:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const weekStart = monday.toISOString().slice(0, 10);
    const { data: habitLogs, error: habitLogsError } = await supabase.from("habit_logs").select("habit_id,logged_for,completed")
      .eq("workspace_id", workspaceId).in("habit_id", activeHabitIds).gte("logged_for", weekStart).lte("logged_for", today).eq("completed", true);
    completedHabitToday = (habitLogs ?? []).filter((log) => log.logged_for === today).length;
    completedHabitWeek = habitLogs?.length ?? 0;
    habitLogError = Boolean(habitLogsError);
    dashboardErrors.push(habitLogsError);
  }
  const habitStatsError = Boolean(habitLogError || habitError || planError);

  const [upNextResult, todayTaskResult, accountResult] = await Promise.all([
    supabase.from("tasks").select("id,title,status,due_at").eq("workspace_id", workspaceId).not("status", "in", "(completed,cancelled)").order("due_at", { ascending: true, nullsFirst: false }).limit(5),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).not("status", "in", "(completed,cancelled)").gte("due_at", todayStart).lt("due_at", tomorrowStart),
    supabase.from("financial_accounts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("is_active", true),
  ]);
  dashboardErrors.push(upNextResult.error, todayTaskResult.error, accountResult.error);
  const tasks = upNextResult.data ?? [];
  const firstName = profile?.display_name?.trim().split(/\s+/)[0] || "there";
  const dateLabel = new Intl.DateTimeFormat("en-NG", { timeZone: timezone, weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const greeting = greetingInTimezone(timezone);

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <WorkspaceHeader displayName={profile?.display_name}/>
        <section className="relative mt-7 grid overflow-hidden rounded-[28px] bg-[#24252a] p-6 text-white shadow-[0_20px_55px_-38px_#25252a] sm:p-9 xl:grid-cols-[minmax(0,1fr)_260px] xl:gap-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 size-80 rounded-full bg-[#c6b5f4]/15 blur-3xl"/>
          <div className="relative z-10 py-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-bold uppercase tracking-[.16em] text-white/55"><span>{dateLabel}</span><span className="text-[#d9f45b]">·</span><span>Your personal growth space</span></p>
            <h1 className="mt-5 font-sans text-[36px] font-bold leading-[1.08] tracking-[-.045em] sm:text-[48px]">{greeting}, <span className="text-[#d9f45b]">{firstName}.</span></h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/70">{plan?.vision_statement?.trim() || "Make space for the priorities that matter to you. Your plan and progress live here."}</p>
            {plan ? <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-[13px] font-medium text-white/85"><span className="size-2 rounded-full bg-[#d9f45b]"/>{plan.title}</p> : <p className="mt-6 inline-flex rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-[13px] text-white/85">{planError ? "Plan data unavailable" : "No active annual plan"}</p>}
          </div>
          <aside aria-label="Today at a glance" className="relative z-10 mt-6 flex flex-col rounded-2xl border border-white/10 bg-white/[.06] p-5 xl:mt-0 xl:justify-between">
            <p className="text-[11px] font-bold uppercase tracking-[.16em] text-white/45">Today at a glance</p>
            <div className="mt-5"><p className="font-sans text-[38px] font-bold tracking-[-.04em] text-white">{todayTaskResult.error ? "—" : todayTaskResult.count ?? 0}</p><p className="text-[13px] text-white/55">tasks due today</p></div>
            <div className="mt-5 border-t border-white/10 pt-4"><p className="text-[22px] font-bold text-[#c6b5f4]">{habitStatsError ? "—" : completedHabitToday}</p><p className="mt-0.5 text-[13px] text-white/55">habit check-ins today</p></div>
          </aside>
        </section>

        {dashboardErrors.some(Boolean) && <div role="alert" className="mt-5 rounded-xl border border-[#ead6c6] bg-[#fff8ef] px-4 py-3 text-[14px] leading-relaxed text-[#78552e]">Some dashboard data could not be loaded from Supabase. Counts below may be incomplete; refresh the page, and check the project migrations and connection if this continues.</div>}

        <nav aria-label="Planning modules" className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { href: "/goals", title: "Goals", count: planError || goalError ? "—" : goalCount, icon: Target, label: "active goals", tone: "bg-[#f1edff] text-[#7658c7]" },
            { href: "/tasks", title: "Tasks", count: todayTaskResult.error ? "—" : todayTaskResult.count ?? 0, icon: CalendarCheck, label: "due today", tone: "bg-[#eaf5ff] text-[#3279ad]" },
            { href: "/habits", title: "Habits", count: planError || habitError ? "—" : habitCount, icon: CheckCircle2, label: "active habits", tone: "bg-[#f1f8df] text-[#657a28]" },
            { href: "/finance", title: "Finance", count: accountResult.error ? "—" : accountResult.count ?? 0, icon: Landmark, label: "active accounts", tone: "bg-[#fff0e8] text-[#b8663e]" },
          ].map((item) => <Link key={item.href} href={item.href} className="group flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 shadow-[0_4px_16px_-14px_#292832] transition duration-200 hover:-translate-y-0.5 hover:border-[#c6b5f4] hover:shadow-md sm:p-5">
            <span className={`grid size-11 place-items-center rounded-[15px] ${item.tone}`}><item.icon size={19}/></span>
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{item.title}</span><span className="mt-1 block text-[12px] text-[var(--muted)]">{item.count} {item.label}</span></span>
            <ArrowRight size={14} className="text-[var(--muted)]"/>
          </Link>)}
        </nav>

        <section className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(250px,.7fr)]">
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[.17em] text-[var(--muted)]">Your week, in motion</p><h2 className="mt-2 font-serif text-[24px] text-[var(--forest)]">Small actions are adding up.</h2><p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">{habitStatsError ? "Your habit activity could not be loaded just now." : `${completedHabitWeek} habit ${completedHabitWeek === 1 ? "check-in" : "check-ins"} recorded this week.`} Keep your rhythm visible, then choose one next step that feels manageable.</p><Link href="/habits" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white">Review your habit progress <ArrowRight size={14}/></Link></article>
          <article className="flex flex-col justify-between rounded-2xl border border-[#e6e2d8] bg-[#f2f0e8] p-5 sm:p-6"><div><p className="text-[11px] font-bold uppercase tracking-[.17em] text-[#8b7137]">A gentle reminder</p><h2 className="mt-2 font-serif text-[21px] text-[var(--forest)]">Progress doesn’t need to be perfect.</h2><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">One clear priority can make today feel lighter.</p></div><Link href="/tasks" className="mt-4 inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold text-[var(--forest)]">Choose a next step <ArrowRight size={14}/></Link></article>
        </section>

        <section className="mt-10">
          <div className="flex items-end justify-between gap-4"><div><p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Your framework</p><h2 className="mt-2 font-serif text-[25px] font-normal tracking-[-.03em] text-[var(--forest)]">The pillars in your plan.</h2></div><span className="hidden text-[13px] text-[var(--muted)] sm:block">{planError || pillarError ? "Pillars unavailable" : pillarResultCountText(pillars.length, plan?.year)}</span></div>
          {pillars.length ? <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{pillars.map((pillar) => (
            <article key={pillar.id} className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-5">
              <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl text-[15px] font-semibold" style={{ backgroundColor: `${pillar.color}18`, color: pillar.color }}>{pillar.short_code}</span><div><h3 className="text-[15px] font-semibold">{pillar.name}</h3><p className="mt-1 text-[13px] text-[var(--muted)]">{pillar.description}</p></div></div>
              <div className="mt-5 flex gap-4 border-t border-[var(--line)] pt-3 text-[13px] text-[var(--muted)]"><span>{goalError ? "—" : goalsByPillar.get(pillar.id) ?? 0} active goals</span><span>{habitError ? "—" : habitsByPillar.get(pillar.id) ?? 0} habits</span></div>
            </article>
          ))}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-[15px] text-[var(--muted)]">{planError || pillarError ? "Pillar data could not be loaded." : plan ? "No active pillars in this plan yet." : "An active annual plan will appear here after workspace setup."}</div>}
        </section>

        <section className="mt-8 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
          <div className="flex items-center justify-between"><div><p className="text-[12px] font-semibold uppercase tracking-[.18em] text-[var(--muted)]">Up next</p><h2 className="mt-1.5 font-serif text-xl text-[var(--forest)]">A few things to keep in view.</h2></div><Waypoints size={17} className="text-[#9b8245]"/></div>
          {tasks.length ? <ul className="mt-4 divide-y divide-[var(--line)]">{tasks.map((task)=><li key={task.id} className="flex items-center justify-between gap-3 py-3 text-[13px]"><span>{task.title}</span><span className="text-[var(--muted)]">{task.due_at ? new Date(task.due_at).toLocaleString("en-NG",{timeZone:timezone,dateStyle:"medium",timeStyle:"short"}) : "No due date"}</span></li>)}</ul> : upNextResult.error ? <p className="mt-4 text-[14px] text-[#9a4438]">Tasks could not be loaded.</p> : <p className="mt-4 text-[14px] text-[var(--muted)]">Your task list is clear. Add a next step when you’re ready.</p>}
          <Link href="/tasks" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-[var(--forest)]">Open tasks <ArrowRight size={12}/></Link>
        </section>
        <footer className="mt-12 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]"><span>Growing intentionally. Living purposefully.</span></footer>
      </div>
    </main>
  );
}

function pillarResultCountText(count: number, year?: number) {
  if (!year) return `${count} ${count === 1 ? "pillar" : "pillars"}`;
  return `${count} ${count === 1 ? "pillar" : "pillars"} · ${year}`;
}
