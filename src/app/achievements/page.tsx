import Link from "next/link";
import { Award, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { createAchievementAction } from "@/app/actions/achievements";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { getActiveAnnualPlan, localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
const pageSize = 20;
const types = ["personal", "career", "learning", "health", "financial", "spiritual", "other"] as const;
const typeLabels: Record<string, string> = {
  personal: "Personal", career: "Career", learning: "Learning", health: "Health",
  financial: "Financial", spiritual: "Spiritual", goal: "Goal completed", milestone: "Milestone completed", other: "Other",
};

type SearchParams = Promise<{ year?: string; pillar?: string; q?: string; page?: string; created?: string; error?: string }>;

export default async function AchievementsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: workspace, error: workspaceError }, { data: plan, error: planError }, { data: preferences, error: preferenceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const yearFilter = params.year && /^\d{4}$/.test(params.year) && Number(params.year) >= 2000 && Number(params.year) <= 2200 ? params.year : "";
  const pillarFilter = params.pillar && /^[0-9a-f-]{36}$/i.test(params.pillar) ? params.pillar : "";
  const query = (params.q ?? "").trim().replace(/[%_\\]/g, "").slice(0, 80);
  const requestedPage = Number(params.page ?? "1");
  const currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  let achievementsQuery = supabase.from("achievements").select("*", { count: "exact" }).eq("workspace_id", workspaceId)
    .order("achieved_on", { ascending: false }).order("created_at", { ascending: false });
  if (yearFilter) achievementsQuery = achievementsQuery.gte("achieved_on", `${yearFilter}-01-01`).lte("achieved_on", `${yearFilter}-12-31`);
  if (pillarFilter) achievementsQuery = achievementsQuery.eq("pillar_id", pillarFilter);
  if (query) achievementsQuery = achievementsQuery.ilike("title", `%${query}%`);
  const [achievementResult, pillarResult, goalResult] = await Promise.all([
    achievementsQuery.range((currentPage - 1) * pageSize, currentPage * pageSize - 1),
    supabase.from("pillars").select("id,name,short_code,color,is_active,annual_plan_id").eq("workspace_id", workspaceId).order("display_order"),
    plan ? supabase.from("goals").select("id,title,pillar_id").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).is("archived_at", null).order("title") : Promise.resolve({ data: [], error: null }),
  ]);
  const achievements = achievementResult.data ?? [];
  const pillars = pillarResult.data ?? [];
  const goals = goalResult.data ?? [];
  const pillarById = new Map(pillars.map((pillar) => [pillar.id, pillar]));
  const relatedGoalIds = [...new Set(achievements.map((achievement) => achievement.related_goal_id).filter((id): id is string => Boolean(id)))];
  const relatedGoalResult = relatedGoalIds.length
    ? await supabase.from("goals").select("id,title").eq("workspace_id", workspaceId).in("id", relatedGoalIds)
    : { data: [], error: null };
  const relatedGoals = new Map((relatedGoalResult.data ?? []).map((goal) => [goal.id, goal.title]));
  const dataError = Boolean(profileError || workspaceError || planError || preferenceError || achievementResult.error || pillarResult.error || goalResult.error || relatedGoalResult.error);
  const totalCount = achievementResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const baseQuery = new URLSearchParams();
  if (yearFilter) baseQuery.set("year", yearFilter);
  if (pillarFilter) baseQuery.set("pillar", pillarFilter);
  if (query) baseQuery.set("q", query);
  const queryString = baseQuery.toString();
  const pageHref = (page: number) => `/achievements?${queryString ? `${queryString}&` : ""}page=${page}`;
  const errorMessages: Record<string, string> = {
    invalid: "Check the achievement details and try again.",
    association: "Choose a goal and pillar from your workspace that belong together.",
    save: "We couldn’t save the achievement. Refresh and try again.",
  };

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <section className="mt-9 flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]">Notice the progress you’ve made</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Achievements</h1><p className="mt-2 text-[15px] text-[var(--muted)]">A record of meaningful steps, saved in your private workspace.</p></div>
      <span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 py-2 text-[13px] text-[var(--muted)]">{totalCount} recorded</span>
    </section>
    {params.created && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Achievement saved.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.save}</p>}

    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(290px,.75fr)]">
      <section className="min-w-0">
        <form method="get" className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:grid-cols-[1fr_150px_190px_auto] sm:items-end">
          <label className="block text-[12px] font-medium">Search title<input name="q" defaultValue={query} maxLength={80} className="form-input" placeholder="What did you accomplish?"/></label>
          <label className="block text-[12px] font-medium">Year<select name="year" defaultValue={yearFilter} className="form-input"><option value="">All years</option>{Array.from({ length: 11 }, (_, index) => String(Number(today.slice(0, 4)) - 5 + index)).map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label className="block text-[12px] font-medium">Pillar<select name="pillar" defaultValue={pillarFilter} className="form-input"><option value="">All pillars</option>{pillars.map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.short_code} · {pillar.name}</option>)}</select></label>
          <button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white">Filter</button>
        </form>

        {achievementResult.error ? <DataLoadNotice className="mt-4"/> : achievements.length ? <div className="mt-4 space-y-3">{achievements.map((achievement) => {
          const pillar = achievement.pillar_id ? pillarById.get(achievement.pillar_id) : null;
          return <article key={achievement.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
            <div className="flex items-start gap-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f3f0e8] text-[#9b8245]"><Award size={19}/></span><div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#edf2eb] px-2.5 py-1 text-[11px] font-medium text-[var(--forest)]">{typeLabels[achievement.achievement_type] ?? "Achievement"}</span>{pillar && <span className="text-[12px] text-[var(--muted)]">{pillar.name}</span>}</div>
              <h2 className="mt-2 font-serif text-[21px] leading-tight text-[var(--forest)]">{achievement.title}</h2>
              {achievement.description && <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--muted)]">{achievement.description}</p>}
              {achievement.related_goal_id && relatedGoals.has(achievement.related_goal_id) && <p className="mt-3 text-[12px] text-[var(--muted)]">Related goal: <Link href={`/goals/${achievement.related_goal_id}`} className="font-medium text-[var(--forest)] hover:underline">{relatedGoals.get(achievement.related_goal_id)}</Link></p>}
              {achievement.notes && <p className="mt-3 whitespace-pre-wrap border-l-2 border-[var(--gold)] pl-3 text-[13px] leading-relaxed text-[var(--muted)]">{achievement.notes}</p>}
              <p className="mt-4 text-[12px] text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${achievement.achieved_on}T00:00:00Z`))}</p>
            </div></div>
          </article>;
        })}</div> : <div className="mt-4 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><span className="mx-auto grid size-11 place-items-center rounded-xl bg-[#f3f0e8] text-[#9b8245]"><Sparkles size={19}/></span><h2 className="mt-3 font-serif text-xl text-[var(--forest)]">Your progress deserves to be remembered.</h2><p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-[var(--muted)]">Record a personal achievement here. Completing goals and milestones will also add them to this timeline automatically.</p></div>}

        {!achievementResult.error && totalPages > 1 && <nav aria-label="Achievement pages" className="mt-5 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3"><span className="text-[13px] text-[var(--muted)]">Page {currentPage} of {totalPages}</span><div className="flex gap-2">{currentPage > 1 && <Link href={pageHref(currentPage - 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]"><ChevronLeft size={14}/> Previous</Link>}{currentPage < totalPages && <Link href={pageHref(currentPage + 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]">Next <ChevronRight size={14}/></Link>}</div></nav>}
      </section>

      <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><p className="text-[12px] font-semibold uppercase tracking-[.17em] text-[var(--muted)]">Mark the moment</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Record an achievement</h2><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">Save a milestone from your life, work, learning or wellbeing.</p>
        <form action={createAchievementAction} className="mt-5 space-y-3">
          <label className="block text-[13px] font-medium">Title<input name="title" required minLength={2} maxLength={160} className="form-input" placeholder="What are you proud of?"/></label>
          <label className="block text-[13px] font-medium">Details<textarea name="description" rows={3} maxLength={2000} className="form-input" placeholder="Add a little context"/></label>
          <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Type<select name="achievementType" className="form-input">{types.map((type) => <option key={type} value={type}>{typeLabels[type]}</option>)}</select></label><label className="block text-[13px] font-medium">Date<input name="achievedOn" type="date" defaultValue={today} required className="form-input"/></label></div>
          <label className="block text-[13px] font-medium">Pillar <span className="font-normal text-[var(--muted)]">(optional)</span><select name="pillarId" className="form-input"><option value="">No pillar</option>{pillars.filter((pillar) => pillar.is_active && (!plan || pillar.annual_plan_id === plan.id)).map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.short_code} · {pillar.name}</option>)}</select></label>
          <label className="block text-[13px] font-medium">Related goal <span className="font-normal text-[var(--muted)]">(optional)</span><select name="goalId" className="form-input"><option value="">No related goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
          <label className="block text-[13px] font-medium">Notes <span className="font-normal text-[var(--muted)]">(optional)</span><textarea name="notes" rows={3} maxLength={3000} className="form-input" placeholder="Keep a note for future you"/></label>
          <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">Save achievement</button>
        </form>
      </aside>
    </div>
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
