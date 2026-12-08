import { BookOpen, ChevronLeft, ChevronRight, LockKeyhole, Search } from "lucide-react";
import Link from "next/link";
import { createJournalEntryAction, deleteJournalEntryAction, updateJournalEntryAction } from "@/app/actions/journal";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
const pageSize = 10;
const entryTypes = ["daily", "gratitude", "spiritual", "weekly", "monthly", "lesson", "note"] as const;
const entryLabels: Record<string, string> = { daily: "Daily journal", gratitude: "Gratitude", spiritual: "Spiritual reflection", weekly: "Weekly reflection", monthly: "Monthly reflection", lesson: "Lesson learned", note: "Personal note" };
const moodLabels = ["", "Very low", "Low", "Steady", "Good", "Very good"];
type JournalSearch = Promise<{ q?: string; type?: string; from?: string; to?: string; page?: string; created?: string; updated?: string; deleted?: string; error?: string }>;

export default async function JournalPage({ searchParams }: { searchParams: JournalSearch }) {
  const params = await searchParams;
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: preferences, error: preferenceError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const query = (params.q ?? "").trim().replace(/[^a-zA-Z0-9\s-]/g, " ").replace(/\s+/g, " ").slice(0, 80);
  const typeFilter = entryTypes.includes(params.type as typeof entryTypes[number]) ? params.type as typeof entryTypes[number] : "";
  const validDate = (value?: string) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  const from = validDate(params.from) ? params.from! : "";
  const to = validDate(params.to) ? params.to! : "";
  const parsedPage = Number(params.page ?? "1");
  const currentPage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  let entriesQuery = supabase.from("journal_entries").select("*", { count: "exact" }).eq("workspace_id", workspaceId).eq("owner_id", userId)
    .order("entry_date", { ascending: false }).order("created_at", { ascending: false });
  if (query) entriesQuery = entriesQuery.or(`title.ilike.%${query}%,content.ilike.%${query}%`);
  if (typeFilter) entriesQuery = entriesQuery.eq("entry_type", typeFilter);
  if (from) entriesQuery = entriesQuery.gte("entry_date", from);
  if (to) entriesQuery = entriesQuery.lte("entry_date", to);
  const entryResult = await entriesQuery.range((currentPage - 1) * pageSize, currentPage * pageSize - 1);
  const entries = entryResult.data ?? [];
  const totalCount = entryResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const dataError = Boolean(profileError || preferenceError || workspaceError || entryResult.error);
  const baseParams = new URLSearchParams();
  if (query) baseParams.set("q", query);
  if (typeFilter) baseParams.set("type", typeFilter);
  if (from) baseParams.set("from", from);
  if (to) baseParams.set("to", to);
  const suffix = baseParams.toString();
  const pageHref = (page: number) => `/journal?${suffix ? `${suffix}&` : ""}page=${page}`;
  const errorMessages: Record<string, string> = {
    invalid: "Check the entry details. Tags can contain up to 12 items, with no tag longer than 32 characters.",
    save: "We couldn’t save that journal change. Refresh and try again.",
  };

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <section className="mt-9 flex flex-wrap items-end justify-between gap-4"><div><p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]"><LockKeyhole size={13}/> Only you can read these entries</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Journal & reflection</h1><p className="mt-2 text-[15px] text-[var(--muted)]">A private place to notice what matters and what you’re learning.</p></div><span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 py-2 text-[13px] text-[var(--muted)]">{totalCount} {totalCount === 1 ? "entry" : "entries"}</span></section>
    {params.created && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Journal entry saved.</p>}
    {params.updated && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Journal entry updated.</p>}
    {params.deleted && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Journal entry deleted.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.save}</p>}

    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(290px,.75fr)]">
      <section className="min-w-0">
        <form method="get" className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:grid-cols-2 xl:grid-cols-[1fr_160px_150px_150px_auto] xl:items-end">
          <label className="block text-[12px] font-medium">Search your entries<div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"/><input name="q" defaultValue={query} maxLength={80} className="form-input pl-9" placeholder="Search title or writing"/></div></label>
          <label className="block text-[12px] font-medium">Entry type<select name="type" defaultValue={typeFilter} className="form-input"><option value="">All types</option>{entryTypes.map((type) => <option key={type} value={type}>{entryLabels[type]}</option>)}</select></label>
          <label className="block text-[12px] font-medium">From<input name="from" type="date" defaultValue={from} className="form-input"/></label>
          <label className="block text-[12px] font-medium">To<input name="to" type="date" defaultValue={to} className="form-input"/></label>
          <button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white">Filter</button>
        </form>

        {entryResult.error ? <DataLoadNotice className="mt-4"/> : entries.length ? <div className="mt-4 space-y-3">{entries.map((entry) => <article key={entry.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#edf2eb] px-2.5 py-1 text-[11px] font-medium text-[var(--forest)]">{entryLabels[entry.entry_type]}</span><time dateTime={entry.entry_date} className="text-[12px] text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${entry.entry_date}T00:00:00Z`))}</time>{entry.mood !== null && <span className="text-[12px] text-[var(--muted)]">Mood · {moodLabels[entry.mood]}</span>}</div><h2 className="mt-2 font-serif text-[21px] leading-tight text-[var(--forest)]">{entry.title}</h2></div><BookOpen size={17} className="shrink-0 text-[#9b8245]"/></div>
          <p className="mt-3 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[var(--charcoal)]">{entry.content}</p>
          {entry.tags.length > 0 && <ul aria-label="Tags" className="mt-4 flex flex-wrap gap-2">{entry.tags.map((tag) => <li key={tag} className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[11px] text-[var(--muted)]">#{tag}</li>)}</ul>}
          <details className="mt-4 border-t border-[var(--line)] pt-3"><summary className="cursor-pointer text-[13px] font-medium text-[var(--forest)]">Edit entry</summary><form action={updateJournalEntryAction} className="mt-4 space-y-3">
            <input type="hidden" name="entryId" value={entry.id}/>
            <label className="block text-[13px] font-medium">Title<input name="title" required minLength={2} maxLength={160} defaultValue={entry.title} className="form-input"/></label>
            <label className="block text-[13px] font-medium">Entry<textarea name="content" required maxLength={10000} rows={8} defaultValue={entry.content} className="form-input"/></label>
            <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Type<select name="entryType" defaultValue={entry.entry_type} className="form-input">{entryTypes.map((type) => <option key={type} value={type}>{entryLabels[type]}</option>)}</select></label><label className="block text-[13px] font-medium">Date<input name="entryDate" type="date" defaultValue={entry.entry_date} required className="form-input"/></label></div>
            <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Mood<select name="mood" defaultValue={entry.mood ?? ""} className="form-input"><option value="">Not set</option>{moodLabels.slice(1).map((label, index) => <option key={label} value={index + 1}>{index + 1} · {label}</option>)}</select></label><label className="block text-[13px] font-medium">Tags<input name="tags" defaultValue={entry.tags.join(", ")} maxLength={500} className="form-input" placeholder="work, gratitude"/></label></div>
            <div className="flex flex-wrap items-center justify-between gap-3"><button className="rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] font-semibold text-white">Save changes</button></div>
          </form><form action={deleteJournalEntryAction} className="mt-3 border-t border-[var(--line)] pt-3"><input type="hidden" name="entryId" value={entry.id}/><button className="text-[13px] font-medium text-[#8c554b]">Delete this entry</button></form></details>
        </article>)}</div> : <div className="mt-4 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><span className="mx-auto grid size-11 place-items-center rounded-xl bg-[#edf2eb] text-[var(--forest)]"><BookOpen size={19}/></span><h2 className="mt-3 font-serif text-xl text-[var(--forest)]">Give your thoughts a place to land.</h2><p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-[var(--muted)]">Write a daily note, gratitude list, spiritual reflection or lesson learned. Your entries are private to your account.</p></div>}

        {!entryResult.error && totalPages > 1 && <nav aria-label="Journal pages" className="mt-5 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3"><span className="text-[13px] text-[var(--muted)]">Page {currentPage} of {totalPages}</span><div className="flex gap-2">{currentPage > 1 && <Link href={pageHref(currentPage - 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]"><ChevronLeft size={14}/> Previous</Link>}{currentPage < totalPages && <Link href={pageHref(currentPage + 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]">Next <ChevronRight size={14}/></Link>}</div></nav>}
      </section>

      <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><p className="text-[12px] font-semibold uppercase tracking-[.17em] text-[var(--muted)]">A quiet moment for yourself</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">New journal entry</h2><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">Choose a prompt style, write in your own words, and save it privately.</p>
        <form action={createJournalEntryAction} className="mt-5 space-y-3">
          <label className="block text-[13px] font-medium">Title<input name="title" required minLength={2} maxLength={160} className="form-input" placeholder="What’s on your mind?"/></label>
          <label className="block text-[13px] font-medium">Entry<textarea name="content" required maxLength={10000} rows={8} className="form-input" placeholder="Take your time…"/></label>
          <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Type<select name="entryType" className="form-input">{entryTypes.map((type) => <option key={type} value={type}>{entryLabels[type]}</option>)}</select></label><label className="block text-[13px] font-medium">Date<input name="entryDate" type="date" required defaultValue={today} className="form-input"/></label></div>
          <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Mood<select name="mood" className="form-input"><option value="">Not set</option>{moodLabels.slice(1).map((label, index) => <option key={label} value={index + 1}>{index + 1} · {label}</option>)}</select></label><label className="block text-[13px] font-medium">Tags<input name="tags" maxLength={500} className="form-input" placeholder="work, gratitude"/></label></div>
          <p className="text-[12px] text-[var(--muted)]">Separate tags with commas. Use up to 12 tags.</p>
          <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">Save privately</button>
        </form>
      </aside>
    </div>
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
