import Link from "next/link";
import { ArrowRight, BookHeart, CalendarDays, CheckCircle2 } from "lucide-react";
import { saveReviewAction } from "@/app/actions/reviews";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type ReviewParams = Promise<{ type?: string; year?: string; month?: string; saved?: string; error?: string }>;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const metricLabels: Record<string, string> = {
  goals_completed: "Goals completed", milestones_completed: "Milestones completed", tasks_completed: "Tasks completed",
  habit_checkins: "Habit check-ins completed", achievements_recorded: "Achievements recorded", journal_entries: "Journal entries written",
};

export default async function ReviewsPage({ searchParams }: { searchParams: ReviewParams }) {
  const params = await searchParams;
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: preferences, error: preferenceError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const currentYear = Number(today.slice(0, 4));
  const selectedType = params.type === "annual" ? "annual" : "monthly";
  const requestedYear = Number(params.year);
  const year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2200 ? requestedYear : currentYear;
  const requestedMonth = Number(params.month);
  const month = Number.isInteger(requestedMonth) && requestedMonth >= 1 && requestedMonth <= 12 ? requestedMonth : Number(today.slice(5, 7));
  const periodStart = selectedType === "annual" ? `${year}-01-01` : `${year}-${String(month).padStart(2, "0")}-01`;
  const [{ data: selectedReview, error: reviewError }, { data: history, error: historyError }] = await Promise.all([
    supabase.from("reviews").select("*").eq("workspace_id", workspaceId).eq("owner_id", userId).eq("review_type", selectedType).eq("period_start", periodStart).maybeSingle(),
    supabase.from("reviews").select("id,review_type,period_start,period_end,updated_at").eq("workspace_id", workspaceId).eq("owner_id", userId).order("period_start", { ascending: false }).limit(20),
  ]);
  const metricResult = selectedReview
    ? await supabase.from("review_metrics").select("metric_key,metric_value,unit").eq("workspace_id", workspaceId).eq("review_id", selectedReview.id).order("metric_key")
    : { data: [], error: null };
  const dataError = Boolean(profileError || preferenceError || workspaceError || reviewError || historyError || metricResult.error);
  const errorMessages: Record<string, string> = { invalid: "Choose a valid review period and add at least one accomplishment.", save: "We couldn’t save this review. Check that the latest Supabase migrations are applied, then try again." };
  const periodLabel = selectedType === "annual" ? `${year} annual review` : `${months[month - 1]} ${year} review`;
  const yearOptions = Array.from({ length: 11 }, (_, index) => String(currentYear - 5 + index));

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <section className="mt-9"><p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]"><BookHeart size={14}/> Pause, notice, choose what’s next</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Reviews & reflection</h1><p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--muted)]">Reflect on what happened, what you learned, and where you want to focus next.</p></section>
    {params.saved && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Your review and its activity snapshot are saved.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.save}</p>}

    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-7">
        <form method="get" className="flex flex-wrap items-end gap-3 border-b border-[var(--line)] pb-5">
          <label className="block min-w-36 flex-1 text-[12px] font-medium">Review<select name="type" defaultValue={selectedType} className="form-input"><option value="monthly">Monthly reflection</option><option value="annual">Annual review</option></select></label>
          <label className="block min-w-28 text-[12px] font-medium">Year<select name="year" defaultValue={String(year)} className="form-input">{yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
          <label className={`block min-w-36 text-[12px] font-medium ${selectedType === "annual" ? "opacity-50" : ""}`}>Month<select name="month" defaultValue={String(month)} disabled={selectedType === "annual"} className="form-input">{months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></label>
          <button className="min-h-11 rounded-xl border border-[var(--line)] px-4 text-[13px] font-medium text-[var(--forest)]">Open review</button>
        </form>

        <div className="mt-5 flex items-start justify-between gap-3"><div><p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.17em] text-[var(--muted)]"><CalendarDays size={13}/>{selectedReview ? "Saved reflection" : "New reflection"}</p><h2 className="mt-1 font-serif text-[25px] text-[var(--forest)]">{periodLabel}</h2></div>{selectedReview && <span className="rounded-full bg-[#edf2eb] px-2.5 py-1 text-[11px] font-medium text-[var(--forest)]">Saved</span>}</div>
        <form action={saveReviewAction} className="mt-5 space-y-4">
          <input type="hidden" name="reviewType" value={selectedType}/><input type="hidden" name="year" value={year}/><input type="hidden" name="month" value={month}/>
          <label className="block text-[14px] font-medium">What did you accomplish this {selectedType === "annual" ? "year" : "month"}?<textarea name="accomplishments" required minLength={1} maxLength={5000} rows={4} defaultValue={selectedReview?.accomplishments ?? ""} className="form-input" placeholder="Name the things you moved forward, big or small."/></label>
          <label className="block text-[14px] font-medium">What was your biggest achievement?<textarea name="biggestAchievement" maxLength={3000} rows={3} defaultValue={selectedReview?.biggest_achievement ?? ""} className="form-input" placeholder="What stands out most?"/></label>
          <label className="block text-[14px] font-medium">Which goals progressed?<textarea name="goalsProgress" maxLength={3000} rows={3} defaultValue={selectedReview?.goals_progress ?? ""} className="form-input" placeholder="What moved forward, and what needs attention?"/></label>
          <label className="block text-[14px] font-medium">Where did you struggle?<textarea name="struggles" maxLength={3000} rows={3} defaultValue={selectedReview?.struggles ?? ""} className="form-input" placeholder="What felt difficult or got in the way?"/></label>
          <label className="block text-[14px] font-medium">What did you learn?<textarea name="lessonsLearned" maxLength={3000} rows={3} defaultValue={selectedReview?.lessons_learned ?? ""} className="form-input" placeholder="What do you want to remember?"/></label>
          <label className="block text-[14px] font-medium">What would you improve next {selectedType === "annual" ? "year" : "month"}?<textarea name="improvements" maxLength={3000} rows={3} defaultValue={selectedReview?.improvements ?? ""} className="form-input" placeholder="What change would make the biggest difference?"/></label>
          <label className="block text-[14px] font-medium">What are your priorities for next {selectedType === "annual" ? "year" : "month"}?<textarea name="nextPriorities" maxLength={3000} rows={3} defaultValue={selectedReview?.next_priorities ?? ""} className="form-input" placeholder="Choose a few meaningful next steps."/></label>
          <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">{selectedReview ? "Update review" : "Save review"}</button>
        </form>
      </section>

      <aside className="space-y-5">
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]"><CheckCircle2 size={14}/> From your saved records</p><h2 className="mt-1 font-serif text-[21px] text-[var(--forest)]">Activity snapshot</h2><p className="mt-1 text-[13px] text-[var(--muted)]">Counts are captured when you save this review.</p>
          {selectedReview ? metricResult.error ? <DataLoadNotice className="mt-4"/> : <dl className="mt-4 divide-y divide-[var(--line)]">{(metricResult.data ?? []).map((metric) => <div key={metric.metric_key} className="flex items-center justify-between gap-3 py-2.5"><dt className="text-[13px] text-[var(--muted)]">{metricLabels[metric.metric_key] ?? metric.metric_key}</dt><dd className="font-serif text-[18px] text-[var(--forest)]">{Number(metric.metric_value)}</dd></div>)}</dl> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-4 text-[13px] leading-relaxed text-[var(--muted)]">Save the reflection to capture completed goals, milestones, tasks, habits, achievements and journal entries from this period.</p>}
          <Link href="/dashboard" className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[var(--forest)]">Return to overview <ArrowRight size={13}/></Link>
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[21px] text-[var(--forest)]">Past reviews</h2>{historyError ? <DataLoadNotice className="mt-4"/> : history?.length ? <ul className="mt-3 divide-y divide-[var(--line)]">{history.map((review) => <li key={review.id} className="py-3"><Link href={`/reviews?type=${review.review_type}&year=${review.period_start.slice(0, 4)}&month=${Number(review.period_start.slice(5, 7))}`} className="flex items-center justify-between gap-3 text-[13px] hover:text-[var(--forest)]"><span>{review.review_type === "annual" ? `${review.period_start.slice(0, 4)} annual review` : `${new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${review.period_start}T00:00:00Z`))} review`}</span><ArrowRight size={13} className="shrink-0"/></Link></li>)}</ul> : <p className="mt-3 text-[13px] leading-relaxed text-[var(--muted)]">Your saved monthly and annual reflections will appear here.</p>}</section>
      </aside>
    </div>
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
