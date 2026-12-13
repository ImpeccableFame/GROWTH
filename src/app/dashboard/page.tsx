import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Landmark,
  Target,
} from "lucide-react";
import { DashboardHero } from "@/components/dashboard-hero";
import { WorkspaceHeader } from "@/components/workspace-header";
import {
  addCalendarDays,
  getActiveAnnualPlan,
  greetingInTimezone,
  localDateInTimezone,
  localDateTimeToUtc,
  requireWorkspaceContext,
} from "@/lib/workspace-context";

type DashboardPillar = {
  id: string;
  short_code: string;
  name: string;
  description: string;
  color: string;
  display_order: number;
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [
    { data: profile, error: profileError },
    { data: plan, error: planError },
    { data: preferences, error: preferenceError },
    { data: workspace, error: workspaceError },
  ] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase
      .from("workspaces")
      .select("timezone")
      .eq("id", workspaceId)
      .maybeSingle(),
  ]);
  const timezone =
    preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const tomorrow = addCalendarDays(today, 1);
  const todayStart = localDateTimeToUtc(today, 0, timezone).toISOString();
  const tomorrowStart = localDateTimeToUtc(tomorrow, 0, timezone).toISOString();
  const dashboardErrors = [
    profileError,
    planError,
    preferenceError,
    workspaceError,
  ].filter(Boolean);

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
      supabase
        .from("pillars")
        .select("id,short_code,name,description,color,display_order")
        .eq("annual_plan_id", plan.id)
        .eq("is_active", true)
        .order("display_order"),
      supabase
        .from("goals")
        .select("id,pillar_id")
        .eq("workspace_id", workspaceId)
        .eq("annual_plan_id", plan.id)
        .is("archived_at", null)
        .not("status", "in", "(completed,cancelled)"),
      supabase
        .from("habits")
        .select("id,pillar_id")
        .eq("workspace_id", workspaceId)
        .eq("annual_plan_id", plan.id)
        .eq("is_active", true),
    ]);
    pillars = pillarResult.data ?? [];
    goalCount = goalResult.data?.length ?? 0;
    habitCount = habitResult.data?.length ?? 0;
    activeHabitIds = (habitResult.data ?? []).map((habit) => habit.id);
    goalsByPillar = new Map(
      (goalResult.data ?? []).map((goal) => [
        goal.pillar_id,
        (goalsByPillar.get(goal.pillar_id) ?? 0) + 1,
      ]),
    );
    habitsByPillar = new Map(
      (habitResult.data ?? []).map((habit) => [
        habit.pillar_id,
        (habitsByPillar.get(habit.pillar_id) ?? 0) + 1,
      ]),
    );
    pillarError = Boolean(pillarResult.error);
    goalError = Boolean(goalResult.error);
    habitError = Boolean(habitResult.error);
    dashboardErrors.push(
      pillarResult.error,
      goalResult.error,
      habitResult.error,
    );
  }

  if (activeHabitIds.length) {
    const monday = new Date(`${today}T00:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const weekStart = monday.toISOString().slice(0, 10);
    const { data: habitLogs, error: habitLogsError } = await supabase
      .from("habit_logs")
      .select("habit_id,logged_for,completed")
      .eq("workspace_id", workspaceId)
      .in("habit_id", activeHabitIds)
      .gte("logged_for", weekStart)
      .lte("logged_for", today)
      .eq("completed", true);
    completedHabitToday = (habitLogs ?? []).filter(
      (log) => log.logged_for === today,
    ).length;
    completedHabitWeek = habitLogs?.length ?? 0;
    habitLogError = Boolean(habitLogsError);
    dashboardErrors.push(habitLogsError);
  }
  const habitStatsError = Boolean(habitLogError || habitError || planError);

  const [upNextResult, todayTaskResult, accountResult] = await Promise.all([
    supabase
      .from("tasks")
      .select("id,title,status,priority,due_at")
      .eq("workspace_id", workspaceId)
      .not("status", "in", "(completed,cancelled)")
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .not("status", "in", "(completed,cancelled)")
      .gte("due_at", todayStart)
      .lt("due_at", tomorrowStart),
    supabase
      .from("financial_accounts")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("is_active", true),
  ]);
  dashboardErrors.push(
    upNextResult.error,
    todayTaskResult.error,
    accountResult.error,
  );
  const tasks = upNextResult.data ?? [];
  const firstName = profile?.display_name?.trim().split(/\s+/)[0] || "there";
  const dateLabel = new Intl.DateTimeFormat("en-NG", {
    timeZone: timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  const greeting = greetingInTimezone(timezone);

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <WorkspaceHeader displayName={profile?.display_name} />
        <DashboardHero
          dateLabel={dateLabel}
          greeting={greeting}
          firstName={firstName}
          planTitle={
            planError ? "Plan data unavailable" : (plan?.title ?? null)
          }
          planVision={plan?.vision_statement ?? null}
          tasksDueToday={
            todayTaskResult.error ? null : (todayTaskResult.count ?? 0)
          }
          nextTaskTitle={upNextResult.error ? null : (tasks[0]?.title ?? null)}
          completedHabitsToday={habitStatsError ? null : completedHabitToday}
          activeHabits={habitStatsError ? null : habitCount}
        />

        {dashboardErrors.some(Boolean) && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[#ead6c6] bg-[#fff8ef] px-4 py-3 text-[14px] leading-relaxed text-[#78552e]"
          >
            Some dashboard data could not be loaded from Supabase. Counts below
            may be incomplete; refresh the page, and check the project
            migrations and connection if this continues.
          </div>
        )}

        <nav
          aria-label="Planning modules"
          className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          {[
            {
              href: "/goals",
              title: "Goals",
              count: planError || goalError ? "—" : goalCount,
              icon: Target,
              label: "active goals",
              tone: "bg-[#f1edff] text-[#7658c7]",
            },
            {
              href: "/tasks",
              title: "Tasks",
              count: todayTaskResult.error ? "—" : (todayTaskResult.count ?? 0),
              icon: CalendarCheck,
              label: "due today",
              tone: "bg-[#eaf5ff] text-[#3279ad]",
            },
            {
              href: "/habits",
              title: "Habits",
              count: planError || habitError ? "—" : habitCount,
              icon: CheckCircle2,
              label: "active habits",
              tone: "bg-[#f1f8df] text-[#657a28]",
            },
            {
              href: "/finance",
              title: "Finance",
              count: accountResult.error ? "—" : (accountResult.count ?? 0),
              icon: Landmark,
              label: "active accounts",
              tone: "bg-[#fff0e8] text-[#b8663e]",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 shadow-[0_4px_16px_-14px_#292832] transition duration-200 hover:-translate-y-0.5 hover:border-[#c6b5f4] hover:shadow-md sm:p-5"
            >
              <span
                className={`grid size-11 place-items-center rounded-[15px] ${item.tone}`}
              >
                <item.icon size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">
                  {item.title}
                </span>
                <span className="mt-1 block text-[12px] text-[var(--muted)]">
                  {item.count} {item.label}
                </span>
              </span>
              <ArrowRight size={14} className="text-[var(--muted)]" />
            </Link>
          ))}
        </nav>

        <section className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(250px,.7fr)]">
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
            <p className="text-[11px] font-bold uppercase tracking-[.17em] text-[var(--muted)]">
              Your week, in motion
            </p>
            <h2 className="mt-2 font-serif text-[24px] text-[var(--forest)]">
              Small actions are adding up.
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">
              {habitStatsError
                ? "Your habit activity could not be loaded just now."
                : `${completedHabitWeek} habit ${completedHabitWeek === 1 ? "check-in" : "check-ins"} recorded this week.`}{" "}
              Keep your rhythm visible, then choose one next step that feels
              manageable.
            </p>
            <Link
              href="/habits"
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white"
            >
              Review your habit progress <ArrowRight size={14} />
            </Link>
          </article>
          <article className="flex flex-col justify-between rounded-2xl border border-[var(--sabbath-line)] bg-[var(--sabbath-tint)] p-5 sm:p-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.17em] text-[var(--sabbath-foreground)]">
                A gentle reminder
              </p>
              <h2 className="mt-2 font-serif text-[21px] text-[var(--forest)]">
                Progress doesn’t need to be perfect.
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">
                One clear priority can make today feel lighter.
              </p>
            </div>
            <Link
              href="/tasks"
              className="mt-4 inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold text-[var(--forest)]"
            >
              Choose a next step <ArrowRight size={14} />
            </Link>
          </article>
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[.18em] text-[var(--muted)]">
                Up next
              </p>
              <h2 className="mt-1.5 font-serif text-[25px] text-[var(--forest)]">
                Bring your next step within reach.
              </h2>
              <p className="mt-1.5 text-[14px] text-[var(--muted)]">
                A short list keeps your attention on what’s coming, not
                everything at once.
              </p>
            </div>
            <Link
              href="/tasks"
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 text-[13px] font-semibold text-[var(--forest)]"
            >
              All tasks <ArrowRight size={14} />
            </Link>
          </div>
          {tasks.length ? (
            <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)]">
              <article className="relative flex min-h-[210px] flex-col justify-between overflow-hidden rounded-[22px] bg-[#24252a] p-5 text-white sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-[#c6b5f4]/15 blur-3xl"
                />
                <div className="relative">
                  <p className="text-[11px] font-bold uppercase tracking-[.17em] text-[#d9f45b]">
                    Next on your list
                  </p>
                  <h3 className="mt-3 max-w-xl break-words font-serif text-[23px] leading-tight sm:text-[27px]">
                    {tasks[0].title}
                  </h3>
                  <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
                    <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 capitalize text-white/80">
                      {tasks[0].priority} priority
                    </span>
                    <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-white/80">
                      {tasks[0].due_at
                        ? new Date(tasks[0].due_at).toLocaleString("en-NG", {
                            timeZone: timezone,
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "No due date"}
                    </span>
                  </div>
                </div>
                <Link
                  href="/tasks"
                  className="relative mt-5 inline-flex min-h-10 w-fit items-center gap-2 rounded-xl bg-[#d9f45b] px-4 text-[13px] font-bold text-[#27282e]"
                >
                  Open this task <ArrowRight size={14} />
                </Link>
              </article>
              <div className="rounded-[22px] border border-[var(--line)] bg-[var(--paper)] p-2 sm:p-3">
                {tasks.slice(1, 5).length ? (
                  <ul className="divide-y divide-[var(--line)]">
                    {tasks.slice(1, 5).map((task) => (
                      <li
                        key={task.id}
                        className="flex min-w-0 items-center gap-3 px-2 py-3.5 sm:px-3"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--background)] text-[var(--muted)]">
                          <CalendarCheck size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-[var(--charcoal)]">
                            {task.title}
                          </p>
                          <p className="mt-1 text-[12px] capitalize text-[var(--muted)]">
                            {task.priority} priority ·{" "}
                            {task.due_at
                              ? new Date(task.due_at).toLocaleString("en-NG", {
                                  timeZone: timezone,
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                })
                              : "No due date"}
                          </p>
                        </div>
                        <ArrowRight
                          size={13}
                          className="shrink-0 text-[var(--muted)]"
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex h-full min-h-32 flex-col justify-center p-4">
                    <p className="font-serif text-lg text-[var(--forest)]">
                      That’s your next step.
                    </p>
                    <p className="mt-1 text-[13px] text-[var(--muted)]">
                      You can add another task whenever you’re ready.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-dashed border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              {upNextResult.error ? (
                <p className="text-[14px] text-[#9a4438]">
                  Tasks could not be loaded right now.
                </p>
              ) : (
                <div>
                  <p className="font-serif text-xl text-[var(--forest)]">
                    A little room to breathe.
                  </p>
                  <p className="mt-1 text-[14px] text-[var(--muted)]">
                    Your task list is clear. Add a next step when you’re ready.
                  </p>
                </div>
              )}
              <Link
                href="/tasks"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white"
              >
                {upNextResult.error ? "Open tasks" : "Add a task"}
                <ArrowRight size={14} />
              </Link>
            </div>
          )}
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">
                Your framework
              </p>
              <h2 className="mt-2 font-serif text-[25px] font-normal tracking-[-.03em] text-[var(--forest)]">
                Where you’re choosing to grow.
              </h2>
              <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-[var(--muted)]">
                Each pillar gives your year a different kind of support. Pick
                one and give it a small next step.
              </p>
            </div>
            <span className="text-[12px] text-[var(--muted)]">
              {planError || pillarError
                ? "Pillars unavailable"
                : pillarResultCountText(pillars.length, plan?.year)}
            </span>
          </div>
          {pillars.length ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {pillars.map((pillar) => {
                const goalTotal = goalsByPillar.get(pillar.id) ?? 0;
                const habitTotal = habitsByPillar.get(pillar.id) ?? 0;
                return (
                  <article
                    key={pillar.id}
                    className="group relative overflow-hidden rounded-[18px] border border-[var(--line)] bg-[var(--paper)] p-5 shadow-[0_5px_20px_-20px_#24252a] transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-1"
                      style={{ backgroundColor: pillar.color }}
                    />
                    <div className="flex items-start gap-3">
                      <span
                        className="grid size-11 shrink-0 place-items-center rounded-[15px] text-[15px] font-bold"
                        style={{
                          backgroundColor: `${pillar.color}18`,
                          color: pillar.color,
                        }}
                      >
                        {pillar.short_code}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif text-[17px] text-[var(--forest)]">
                          {pillar.name}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted)]">
                          {pillar.description}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="rounded-full bg-[var(--background)] px-2.5 py-1 text-[12px] text-[var(--muted)]">
                        {goalError ? "—" : goalTotal}{" "}
                        {goalTotal === 1 ? "active goal" : "active goals"}
                      </span>
                      <span className="rounded-full bg-[var(--background)] px-2.5 py-1 text-[12px] text-[var(--muted)]">
                        {habitError ? "—" : habitTotal}{" "}
                        {habitTotal === 1 ? "habit" : "habits"}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line)] pt-3 text-[12px] font-semibold">
                      <Link
                        href="/goals"
                        className="inline-flex min-h-9 items-center gap-1 text-[var(--forest)] hover:underline"
                      >
                        {goalTotal ? "View goals" : "Add a goal"}
                        <ArrowRight size={12} />
                      </Link>
                      <Link
                        href="/habits"
                        className="inline-flex min-h-9 items-center gap-1 text-[var(--muted)] hover:text-[var(--forest)] hover:underline"
                      >
                        {habitTotal ? "Track habits" : "Add a habit"}
                        <ArrowRight size={12} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-[15px] text-[var(--muted)]">
              {planError || pillarError
                ? "Pillar data could not be loaded."
                : plan
                  ? "No active pillars in this plan yet."
                  : "An active annual plan will appear here after workspace setup."}
            </div>
          )}
        </section>

        <footer className="mt-12 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">
          <span>Growing intentionally. Living purposefully.</span>
        </footer>
      </div>
    </main>
  );
}

function pillarResultCountText(count: number, year?: number) {
  if (!year) return `${count} ${count === 1 ? "pillar" : "pillars"}`;
  return `${count} ${count === 1 ? "pillar" : "pillars"} · ${year}`;
}
