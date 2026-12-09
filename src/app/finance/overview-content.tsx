import Link from "next/link";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CircleDollarSign, Lightbulb, PiggyBank, Wallet } from "lucide-react";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { FinanceNavigation } from "@/components/finance-navigation";
import { ExpenseDonut } from "@/components/expense-donut";
import { moneyFromMinor } from "@/lib/finance/money";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
type Params = Promise<{ month?: string }>;
const validMonth = (value?: string) => Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
const dateOfMonth = (month: string) => `${month}-01`;
const endOfMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const previousMonth = (month: string) => { const date = new Date(`${month}-01T00:00:00Z`); date.setUTCMonth(date.getUTCMonth() - 1); return date.toISOString().slice(0, 7); };
const percent = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0;

export default async function FinanceOverview({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { supabase, workspaceId, userId } = await requireWorkspaceContext();
  const [{ data: workspace, error: workspaceError }, { data: preferences, error: preferencesError }] = await Promise.all([
    supabase.from("workspaces").select("default_currency,timezone").eq("id", workspaceId).maybeSingle(),
    supabase.from("user_preferences").select("currency,timezone").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const month = validMonth(params.month) ? params.month! : today.slice(0, 7);
  const start = dateOfMonth(month);
  const end = endOfMonth(month);
  const previous = previousMonth(month);
  const currency = (preferences?.currency ?? workspace?.default_currency ?? "NGN").trim();
  const [summaryResult, previousResult, categoryResult, budgetResult, accountResult, transactionResult, contributionResult] = await Promise.all([
    supabase.rpc("financial_monthly_summary", { target_workspace: workspaceId, target_month: start, target_currency: currency }),
    supabase.rpc("financial_monthly_summary", { target_workspace: workspaceId, target_month: dateOfMonth(previous), target_currency: currency }),
    supabase.rpc("financial_spending_by_category", { target_workspace: workspaceId, target_start: start, target_end: end, target_currency: currency }),
    supabase.rpc("financial_budget_progress", { target_workspace: workspaceId, target_start: start, target_end: end, target_currency: currency }),
    supabase.from("financial_account_balances").select("account_id,name,account_type,currency,balance_minor,is_active").eq("workspace_id", workspaceId).eq("is_active", true),
    supabase.from("financial_transactions").select("id,transaction_type,source_account_id,category_id,currency,amount_minor,occurred_on,description,reversal_of_id").eq("workspace_id", workspaceId).eq("currency", currency).gte("occurred_on", start).lte("occurred_on", end).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(7),
    supabase.from("savings_contributions").select("amount_minor,contributed_on,goal_id").eq("workspace_id", workspaceId).gte("contributed_on", start).lte("contributed_on", end),
  ]);
  const dataError = Boolean(workspaceError || preferencesError || summaryResult.error || previousResult.error || categoryResult.error || budgetResult.error || accountResult.error || transactionResult.error || contributionResult.error);
  const income = Number(summaryResult.data?.[0]?.total_income_minor ?? 0);
  const expenses = Number(summaryResult.data?.[0]?.total_expense_minor ?? 0);
  const previousExpenses = Number(previousResult.data?.[0]?.total_expense_minor ?? 0);
  const net = income - expenses;
  const saved = (accountResult.data ?? []).filter((account) => account.account_type === "savings" && account.currency.trim() === currency).reduce((total, account) => total + Number(account.balance_minor), 0);
  const available = (accountResult.data ?? []).filter((account) => account.account_type !== "savings" && account.currency.trim() === currency).reduce((total, account) => total + Number(account.balance_minor), 0);
  const monthlyContributions = (contributionResult.data ?? []).reduce((total, entry) => total + Number(entry.amount_minor), 0);
  const categories = (categoryResult.data ?? []).filter((entry) => entry.category_type === "expense" && Number(entry.amount_minor) > 0);
  const categoryTotal = categories.reduce((total, item) => total + Number(item.amount_minor), 0);
  const budgetRows = budgetResult.data ?? [];
  const planned = budgetRows.reduce((total, item) => total + Number(item.allocated_minor), 0);
  const budgetSpent = budgetRows.reduce((total, item) => total + Number(item.spent_minor), 0);
  const transactionRows = transactionResult.data ?? [];
  const accountById = new Map((accountResult.data ?? []).map((item) => [item.account_id, item.name]));
  const categoryById = new Map((categoryResult.data ?? []).map((item) => [item.category_id, item.category_name]));
  const expenseShare = percent(expenses, income);
  const savingsShare = percent(monthlyContributions, income);
  const budgetShare = percent(budgetSpent, planned);
  const change = previousExpenses > 0 ? Math.round((expenses - previousExpenses) / previousExpenses * 100) : null;
  const monthLabel = new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${start}T00:00:00Z`));

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader/>
    <section className="mt-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]">Track your money. Control your spending.</p><h1 className="mt-2 font-serif text-4xl tracking-[-.04em] text-[var(--forest)]">Finance</h1><p className="mt-2 text-sm text-[var(--muted)]">Your personal money picture, built from your records.</p></div>
      <form method="get" className="flex items-end gap-2"><label className="text-xs font-semibold text-[var(--muted)]">Month<input aria-label="Choose finance month" type="month" name="month" defaultValue={month} max={today.slice(0, 7)} className="form-input mt-1 min-w-[150px]"/></label><button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white">View</button></form></section>
    <FinanceNavigation current="/finance"/>
    {dataError && <DataLoadNotice className="mt-5"/>}
    <section aria-label={`${monthLabel} totals`} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {[
        { label: "Income", value: income, icon: ArrowDownLeft, tone: "bg-[#eaf3e8] text-[#355c3b]" },
        { label: "Expenses", value: expenses, icon: ArrowUpRight, tone: "bg-[#fff0e8] text-[#9a5437]" },
        { label: "Available balance", value: available, icon: Wallet, tone: "bg-[#eaf0f8] text-[#405979]" },
        { label: "Savings balance", value: saved, icon: PiggyBank, tone: "bg-[#f1edff] text-[#65549a]" },
        { label: "Budget remaining", value: planned - budgetSpent, icon: CircleDollarSign, tone: "bg-[#f4f0df] text-[#76612a]" },
      ].map(({ label, value, icon: Icon, tone }) => <article key={label} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5"><div className="flex items-center gap-3"><span className={`grid size-10 place-items-center rounded-xl ${tone}`}><Icon size={18}/></span><p className="text-sm font-medium text-[var(--muted)]">{label}</p></div><p className="mt-4 break-words font-serif text-[26px] text-[var(--forest)] sm:text-[28px]">{dataError ? "—" : moneyFromMinor(value, currency)}</p><p className="mt-1 text-xs text-[var(--muted)]">{label === "Available balance" || label === "Savings balance" ? "Current account balance" : `${currency} · ${monthLabel}`}</p></article>)}
    </section>
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[var(--muted)]">Spending distribution</p><h2 className="mt-1 font-serif text-2xl text-[var(--forest)]">Where it went</h2><p className="mt-1 text-sm text-[var(--muted)]">Share of this month’s recorded expenses</p></div>
        {categories.length ? <ExpenseDonut categories={categories.map((item)=>({id:item.category_id,name:item.category_name,color:item.color,amount:Number(item.amount_minor)}))} total={categoryTotal} currency={currency}/> : <div className="mt-5 rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center text-sm text-[var(--muted)]">No expenses recorded for {monthLabel} yet.</div>}
      </section>
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f4f0df] text-[#76612a]"><Lightbulb size={18}/></span><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[var(--muted)]">Based on your entries</p><h2 className="mt-1 font-serif text-2xl text-[var(--forest)]">Money insights</h2></div></div>
        <ul className="mt-4 space-y-3 text-sm">{[
          income > 0 ? `Expenses used ${expenseShare}% of your income this month.` : "Add income to see what share went to expenses.",
          `Your monthly net is ${moneyFromMinor(net,currency)} from income less expenses.`,
          categories[0] ? `${categories[0].category_name} is ${percent(Number(categories[0].amount_minor),categoryTotal)}% of your recorded expenses.` : "Record an expense to see your top spending category.",
          change === null ? (previousExpenses === 0 && expenses > 0 ? "You have spending this month and none recorded last month." : "Add spending in two months to compare your trend.") : `Expenses ${change >= 0 ? "increased" : "decreased"} ${Math.abs(change)}% compared with last month.`,
          planned > 0 ? `You have used ${budgetShare}% of your monthly category budgets.` : "Set category budgets to track your monthly limits.",
          income > 0 ? `Savings contributions were ${savingsShare}% of your income this month.` : "Record savings contributions to track your savings rate.",
        ].map((insight,index)=><li key={index} className="rounded-xl bg-[var(--background)] px-4 py-3 leading-relaxed">{insight}</li>)}</ul>
      </section>
    </div>
    <section className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[var(--muted)]">Ledger</p><h2 className="mt-1 font-serif text-2xl text-[var(--forest)]">Recent transactions</h2></div><Link href="/finance/transactions" className="min-h-10 rounded-xl border border-[var(--line)] px-3 py-2 text-sm font-semibold text-[var(--forest)]">All transactions</Link></div>
      {transactionRows.length ? <ul className="mt-4 divide-y divide-[var(--line)]">{transactionRows.map((item)=><li key={item.id} className="flex items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-center gap-3"><span className={`grid size-9 shrink-0 place-items-center rounded-xl ${item.transaction_type === "income" ? "bg-[#eaf3e8] text-[#355c3b]" : item.transaction_type === "expense" ? "bg-[#fff0e8] text-[#9a5437]" : "bg-[#eaf0f8] text-[#405979]"}`}>{item.transaction_type === "income" ? <ArrowDownLeft size={16}/> : item.transaction_type === "expense" ? <ArrowUpRight size={16}/> : <ArrowLeftRight size={16}/>}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-[var(--charcoal)]">{item.description}</p><p className="truncate text-xs text-[var(--muted)]">{categoryById.get(item.category_id ?? "") ?? "Transfer"} · {accountById.get(item.source_account_id) ?? "Account"} · {item.occurred_on}</p></div></div><p className={`shrink-0 text-sm font-semibold ${item.transaction_type === "income" ? "text-[#355c3b]" : item.transaction_type === "expense" ? "text-[var(--charcoal)]" : "text-[#405979]"}`}>{item.transaction_type === "transfer" ? "" : item.reversal_of_id ? "−" : item.transaction_type === "income" ? "+" : "−"}{moneyFromMinor(Number(item.amount_minor),currency)}</p></li>)}</ul> : <p className="mt-5 rounded-xl border border-dashed border-[var(--line)] p-7 text-center text-sm text-[var(--muted)]">No money activity in this month. Record income or an expense to begin.</p>}
    </section>
  </div></main>;
}
