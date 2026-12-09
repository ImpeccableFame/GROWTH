import Link from "next/link";
import { saveSettingsAction } from "@/app/actions/settings";
import { DataLoadNotice } from "@/components/data-load-notice";
import { PushNotificationSettings } from "@/components/push-notification-settings";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type Params = Promise<{ saved?: string; error?: string }>;

export default async function SettingsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: prefs, error: prefsError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("user_preferences").select("theme,currency,timezone,annual_plan_start_month").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("workspaces").select("default_currency,timezone").eq("id", workspaceId).maybeSingle(),
  ]);
  const dataError = Boolean(profileError || prefsError || workspaceError);
  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-4xl">
    <WorkspaceHeader displayName={profile?.display_name}/>{dataError && <DataLoadNotice className="mt-5"/>}
    {params.saved && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-sm text-[#426743]">Your preferences have been saved.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-sm text-[#8a382e]">Check the details and try saving again.</p>}
    <section className="mt-9"><p className="text-xs font-semibold uppercase tracking-[.19em] text-[#8b7137]">Your account</p><h1 className="mt-2 font-serif text-4xl tracking-[-.04em] text-[var(--forest)]">Settings</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Choose how GROWTH displays dates, amounts and appearance.</p></section>
    <form action={saveSettingsAction} className="mt-6 space-y-5 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-7">
      <label className="block text-sm font-medium">Display name<input className="form-input" name="displayName" required maxLength={100} defaultValue={profile?.display_name ?? ""}/></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Currency (ISO code)<input className="form-input uppercase" name="currency" required minLength={3} maxLength={3} defaultValue={prefs?.currency ?? workspace?.default_currency ?? "NGN"}/></label>
        <label className="block text-sm font-medium">Time zone<select className="form-input" name="timezone" defaultValue={prefs?.timezone ?? workspace?.timezone ?? "Africa/Lagos"}>{["Africa/Lagos","Africa/Accra","Africa/Nairobi","Europe/London","Europe/Paris","America/New_York","America/Los_Angeles","Asia/Dubai","Asia/Kolkata","Asia/Singapore","Australia/Sydney","UTC"].map((zone) => <option key={zone}>{zone}</option>)}</select></label>
        <label className="block text-sm font-medium">Appearance<select className="form-input" name="theme" defaultValue={prefs?.theme ?? "system"}><option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label className="block text-sm font-medium">Annual plan starts in<select className="form-input" name="annualPlanStartMonth" defaultValue={prefs?.annual_plan_start_month ?? 1}>{["January","February","March","April","May","June","July","August","September","October","November","December"].map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
      </div>
      <p className="text-xs leading-relaxed text-[var(--muted)]">Currency changes affect future forms and reports. Existing financial records keep their original currency.</p>
      <button className="min-h-11 rounded-xl bg-[var(--forest)] px-5 text-sm font-semibold text-white">Save preferences</button>
    </form>
    <PushNotificationSettings vapidConfigured={Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT)} deliveryConfigured={Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CRON_SECRET)}/>
    <section className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-7"><h2 className="font-serif text-2xl text-[var(--forest)]">Your data</h2><p className="mt-2 text-sm text-[var(--muted)]">Download a JSON copy of your workspace records and private journal and review entries.</p><Link href="/settings/export" className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-4 text-sm font-medium text-[var(--forest)]">Download my data</Link></section>
  </div></main>;
}
