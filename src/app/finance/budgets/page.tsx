import { randomUUID } from "node:crypto";
import { AlertTriangle, Copy, Plus } from "lucide-react";
import { createBudgetAction } from "@/app/actions/finance";
import { DataLoadNotice } from "@/components/data-load-notice";
import { FinanceNavigation } from "@/components/finance-navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { currencyFractionDigits, moneyFromMinor } from "@/lib/finance/money";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type Params = Promise<{ month?: string; created?: string; error?: string }>;
const isMonth = (month?: string) => Boolean(month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month));
const monthStart = (month: string) => `${month}-01`;
const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);

export default async function BudgetsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { supabase, workspaceId, userId } = await requireWorkspaceContext();
  const [{ data: workspace, error: workspaceError }, { data: prefs, error: prefsError }] = await Promise.all([
    supabase.from("workspaces").select("default_currency,timezone").eq("id",workspaceId).maybeSingle(),
    supabase.from("user_preferences").select("currency,timezone").eq("user_id",userId).eq("workspace_id",workspaceId).maybeSingle(),
  ]);
  const timezone = prefs?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const month = isMonth(params.month) ? params.month! : today.slice(0,7);
  const start = monthStart(month), end = monthEnd(month);
  const date = new Date(`${start}T00:00:00Z`); date.setUTCMonth(date.getUTCMonth()-1);
  const previous = date.toISOString().slice(0,7);
  const previousStart = monthStart(previous), previousEnd = monthEnd(previous);
  const currency = (prefs?.currency ?? workspace?.default_currency ?? "NGN").trim();
  const [categoriesResult, progressResult, previousResult] = await Promise.all([
    supabase.from("financial_categories").select("id,name,color").eq("workspace_id",workspaceId).eq("category_type","expense").eq("is_active",true).order("display_order").order("name"),
    supabase.rpc("financial_budget_progress", { target_workspace:workspaceId,target_start:start,target_end:end,target_currency:currency }),
    supabase.from("budgets").select("id,name,category_id,amount_minor,currency,starts_on,ends_on").eq("workspace_id",workspaceId).eq("currency",currency).eq("period","monthly").eq("is_active",true).lte("starts_on",previousEnd).or(`ends_on.is.null,ends_on.gte.${previousStart}`).order("created_at"),
  ]);
  const categories = categoriesResult.data ?? [];
  const budgets = progressResult.data ?? [];
  const previousByCategory = new Map<string, NonNullable<typeof previousResult.data>[number]>();
  for (const item of previousResult.data ?? []) previousByCategory.set(item.category_id,item);
  const previousBudgets = [...previousByCategory.values()];
  const errors = Boolean(workspaceError || prefsError || categoriesResult.error || progressResult.error || previousResult.error);
  const totalAllocated = budgets.reduce((sum,item)=>sum+Number(item.allocated_minor),0);
  const totalSpent = budgets.reduce((sum,item)=>sum+Number(item.spent_minor),0);
  const label = new Intl.DateTimeFormat("en-NG",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(`${start}T00:00:00Z`));
  const previousLabel = new Intl.DateTimeFormat("en-NG",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(`${previousStart}T00:00:00Z`));

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader/>
    <header className="mt-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.19em] text-[#8b7137]">Give each naira a purpose</p><h1 className="mt-2 font-serif text-4xl tracking-[-.04em] text-[var(--forest)]">Monthly budgets</h1><p className="mt-2 text-sm text-[var(--muted)]">Plan by category and compare your limits with actual spending.</p></div><form method="get" className="flex items-end gap-2"><label className="text-xs font-semibold text-[var(--muted)]">Month<input type="month" name="month" defaultValue={month} className="form-input mt-1 min-w-[150px]"/></label><button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white">View</button></form></header>
    <FinanceNavigation current="/finance/budgets"/>
    {errors && <DataLoadNotice className="mt-5"/>}
    {params.created && <p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Budget saved. Your spending progress uses the ledger entries for {label}.</p>}
    {params.error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0e8] px-4 py-3 text-sm text-[#9a5437]">We couldn’t save that allocation. Check the category, amount and month.</p>}
    <section className="mt-5 grid gap-3 sm:grid-cols-3"><article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><p className="text-sm text-[var(--muted)]">Allocated this month</p><p className="mt-3 font-serif text-3xl text-[var(--forest)]">{moneyFromMinor(totalAllocated,currency)}</p></article><article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><p className="text-sm text-[var(--muted)]">Spent in budgeted categories</p><p className="mt-3 font-serif text-3xl text-[var(--forest)]">{moneyFromMinor(totalSpent,currency)}</p></article><article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><p className="text-sm text-[var(--muted)]">Remaining</p><p className={`mt-3 font-serif text-3xl ${totalAllocated-totalSpent<0?"text-[#a74638]":"text-[var(--forest)]"}`}>{moneyFromMinor(totalAllocated-totalSpent,currency)}</p></article></section>
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[var(--muted)]">Category plan</p><h2 className="mt-1 font-serif text-2xl text-[var(--forest)]">{label}</h2></div>
        {budgets.length ? <div className="mt-5 space-y-4">{budgets.map((budget)=>{const allocated=Number(budget.allocated_minor),spent=Number(budget.spent_minor),used=allocated>0?Math.round(spent/allocated*100):0,remaining=allocated-spent;const alert=used>=85;return <article key={budget.budget_id} className="rounded-xl border border-[var(--line)] p-4"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><i className="mt-1 size-3 shrink-0 rounded-full" style={{backgroundColor:/^#[\da-f]{6}$/i.test(budget.category_color)?budget.category_color:"#65836a"}}/><div className="min-w-0"><h3 className="truncate font-semibold text-[var(--charcoal)]">{budget.category_name}</h3><p className="mt-1 text-xs text-[var(--muted)]">{budget.budget_name}</p></div></div><span className={`shrink-0 text-sm font-bold ${used>=100?"text-[#a74638]":alert?"text-[#9a6a22]":"text-[var(--forest)]"}`}>{used}%</span></div><div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--background)]"><div className={`h-full rounded-full ${used>=100?"bg-[#c35e4e]":alert?"bg-[#c69a48]":"bg-[#6b966f]"}`} style={{width:`${Math.min(100,used)}%`}}/></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-[var(--muted)]">{moneyFromMinor(spent,currency)} spent of {moneyFromMinor(allocated,currency)}</span><span className={remaining<0?"font-semibold text-[#a74638]":"text-[var(--muted)]"}>{remaining<0?`${moneyFromMinor(Math.abs(remaining),currency)} over`:`${moneyFromMinor(remaining,currency)} left`}</span></div>{alert&&<p className={`mt-3 flex items-center gap-2 text-xs ${used>=100?"text-[#a74638]":"text-[#9a6a22]"}`}><AlertTriangle size={14}/>{used>=100?"This category budget has been exceeded.":"You’re close to this category limit."}</p>}</article>})}</div>:<div className="mt-5 rounded-xl border border-dashed border-[var(--line)] p-8 text-center"><h3 className="font-serif text-xl text-[var(--forest)]">No category budgets yet</h3><p className="mt-2 text-sm text-[var(--muted)]">Add a limit beside this list, or reuse a budget from {previousLabel}.</p></div>}
      </section>
      <aside className="space-y-4"><section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-2"><Plus size={18} className="text-[var(--sabbath-foreground)]"/><h2 className="font-serif text-2xl text-[var(--forest)]">Set a category limit</h2></div><p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">We compare it with expenses already recorded for {label}. Transfers to savings are excluded.</p>{categories.length?<form action={createBudgetAction} className="mt-4 space-y-3"><input type="hidden" name="requestKey" value={randomUUID()}/><input type="hidden" name="period" value="monthly"/><input type="hidden" name="currency" value={currency}/><input type="hidden" name="startsOn" value={start}/><label className="block text-sm font-medium">Category<select name="categoryId" className="form-input" required>{categories.map((category)=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="block text-sm font-medium">Monthly limit<input name="amount" type="number" min="0.01" step="any" className="form-input" placeholder="₦0.00" required/></label><label className="block text-sm font-medium">Short label<input name="name" minLength={2} maxLength={100} className="form-input" placeholder="Food budget" required/></label><input type="hidden" name="endsOn" value=""/><button className="min-h-11 w-full rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white">Save monthly budget</button></form>:<p className="mt-4 rounded-xl bg-[var(--background)] p-4 text-sm text-[var(--muted)]">Add an expense category in Transactions before setting a budget.</p>}</section>
      {previousBudgets.length>0&&<section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><div className="flex items-center gap-2"><Copy size={17} className="text-[var(--sabbath-foreground)]"/><h2 className="font-serif text-xl text-[var(--forest)]">Reuse last month</h2></div><p className="mt-2 text-xs text-[var(--muted)]">Create a {label} allocation using an amount from {previousLabel}. You can adjust the amount first.</p><div className="mt-3 space-y-3">{previousBudgets.map((budget)=><form key={budget.id} action={createBudgetAction} className="rounded-xl border border-[var(--line)] p-3"><input type="hidden" name="requestKey" value={randomUUID()}/><input type="hidden" name="categoryId" value={budget.category_id}/><input type="hidden" name="currency" value={currency}/><input type="hidden" name="period" value="monthly"/><input type="hidden" name="startsOn" value={start}/><input type="hidden" name="endsOn" value={end}/><input type="hidden" name="name" value={budget.name}/><label className="text-sm font-semibold">{budget.name}<span className="ml-2 text-xs font-normal text-[var(--muted)]">· {moneyFromMinor(Number(budget.amount_minor),currency)}</span><input name="amount" type="number" min="0.01" step="any" defaultValue={(Number(budget.amount_minor)/(10**currencyFractionDigits(currency))).toFixed(currencyFractionDigits(currency))} className="form-input"/></label><button className="mt-2 min-h-10 w-full rounded-lg border border-[var(--line)] text-sm font-semibold text-[var(--forest)]">Reuse this amount</button></form>)}</div></section>}
      </aside>
    </div>
    <p className="mt-5 text-xs leading-relaxed text-[var(--muted)]">Budgets compare planned category limits with signed ledger entries. Reversals reduce the original category’s spending; savings transfers do not count as expenses.</p>
  </div></main>;
}
