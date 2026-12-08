import { createPillarAction, updatePillarAction, archivePillarAction } from "@/app/actions/pillars";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { getActiveAnnualPlan, requireWorkspaceContext } from "@/lib/workspace-context";

type PillarSettingsProps = { searchParams: Promise<{ saved?: string; error?: string }> };
export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  invalid: "Check the pillar name, short code, icon and colour.",
  plan: "Your active annual plan is not available yet.",
  "in-use": "A pillar with active goals or habits cannot be archived.",
  save: "We couldn’t save that change. Please try again.",
};

export default async function PillarSettingsPage({ searchParams }: PillarSettingsProps) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: plan, error: planError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    getActiveAnnualPlan(supabase, workspaceId),
  ]);
  const pillarResult = plan ? await supabase.from("pillars").select("*").eq("workspace_id", workspaceId).eq("annual_plan_id", plan.id).order("display_order") : null;
  const pillars = pillarResult?.data ?? [];
  const dataError = Boolean(profileError || planError || pillarResult?.error);

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <WorkspaceHeader displayName={profile?.display_name}/>
        {dataError && <DataLoadNotice className="mt-5"/>}
        <div className="mt-10">
          <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-[var(--muted)]">Make your framework personal</p>
          <h1 className="mt-2 font-serif text-[32px] font-normal tracking-[-.04em] text-[var(--forest)]">Manage your pillars</h1>
          <p className="mt-2 text-[14px] text-[var(--muted)]">{plan?.title ?? "No active plan"} · Changes apply to this plan’s pillar set.</p>
        </div>
        {params.saved && <p role="status" className="mt-4 rounded-lg bg-[#edf4ec] px-4 py-3 text-[14px] text-[#426743]">Pillar changes saved.</p>}
        {params.error && <p role="alert" className="mt-4 rounded-lg bg-[#fff5f2] px-4 py-3 text-[14px] text-[#9a4438]">{errors[params.error] ?? errors.save}</p>}
        <div className="mt-6 grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(290px,.7fr)]">
          <section className="space-y-3">
            {pillars?.map((pillar) => (
              <article key={pillar.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
                <div className="mb-4 flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl text-[14px] font-semibold" style={{ backgroundColor: `${pillar.color}18`, color: pillar.color }}>{pillar.short_code}</span>
                  <div><h2 className="text-[15px] font-semibold">{pillar.name}</h2><p className="text-[12px] text-[var(--muted)]">{pillar.is_active ? "Active" : "Archived"}</p></div>
                </div>
                <form action={updatePillarAction} className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="pillarId" value={pillar.id}/>
                  <label className="text-[13px] font-medium">Name<input name="name" required minLength={2} maxLength={80} defaultValue={pillar.name} className="form-input"/></label>
                  <label className="text-[13px] font-medium">Icon key<input name="icon" required maxLength={40} defaultValue={pillar.icon} className="form-input"/></label>
                  <label className="text-[13px] font-medium sm:col-span-2">Description<textarea name="description" maxLength={500} rows={2} defaultValue={pillar.description} className="form-input"/></label>
                  <label className="text-[13px] font-medium">Colour<input name="color" type="color" defaultValue={pillar.color} className="form-input h-10 p-1"/></label>
                  <button className="w-fit self-end rounded-lg bg-[var(--forest)] px-4 py-2.5 text-[13px] text-white">Save pillar</button>
                </form>
                {pillar.is_active && <form action={archivePillarAction} className="mt-3 border-t border-[var(--line)] pt-3">
                  <input type="hidden" name="pillarId" value={pillar.id}/>
                  <button className="text-[13px] text-[#8c554b]">Archive pillar</button>
                </form>}
              </article>
            ))}
          </section>
          <aside className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5">
            <h2 className="font-serif text-xl text-[var(--forest)]">Add a pillar</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">Create another part of your personal framework for this plan.</p>
            <form action={createPillarAction} className="mt-4 space-y-3">
              <label className="block text-[13px] font-medium">Short code<input name="shortCode" required minLength={1} maxLength={8} className="form-input" placeholder="e.g. C"/></label>
              <label className="block text-[13px] font-medium">Name<input name="name" required minLength={2} maxLength={80} className="form-input"/></label>
              <label className="block text-[13px] font-medium">Description<textarea name="description" maxLength={500} rows={3} className="form-input"/></label>
              <label className="block text-[13px] font-medium">Icon key<input name="icon" defaultValue="circle" maxLength={40} className="form-input"/></label>
              <label className="block text-[13px] font-medium">Colour<input name="color" type="color" defaultValue="#173C2A" className="form-input h-10 p-1"/></label>
              <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[13px] font-semibold text-white">Add custom pillar</button>
            </form>
          </aside>
        </div>
      </div>
    </main>
  );
}

