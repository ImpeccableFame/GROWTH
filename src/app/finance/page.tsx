import { randomUUID } from "node:crypto";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Landmark, Wallet } from "lucide-react";
import { WorkspaceHeader } from "@/components/workspace-header";
import { DataLoadNotice } from "@/components/data-load-notice";
import { createBudgetAction, createDebtAction, createFinancialAccountAction, createSavingsGoalAction, recordDebtPaymentAction, recordFinancialTransactionAction, recordSavingsContributionAction } from "@/app/actions/finance";
import { moneyFromMinor } from "@/lib/finance/money";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";

function typeName(accountType: string) {
  return ({ cash: "Cash", bank: "Bank", mobile_wallet: "Mobile wallet", savings: "Savings", other: "Other" } as Record<string, string>)[accountType] ?? accountType;
}

function errorMessage(code?: string) {
  const messages: Record<string, string> = {
    "account-details": "Check the account name, type and currency code.",
    "account-amount": "Enter an opening balance using the decimal places for that currency.",
    "account-save": "We couldn’t save that account. Check the details and try again.",
    "account-select": "Choose an active account from your workspace.",
    "transaction-details": "Check the transaction details and try again.",
    "transaction-amount": "Enter a valid amount for the account currency.",
    destination: "Choose a destination account for the transfer.",
    category: "Choose a category for this income or expense.",
    "transaction-save": "We couldn’t record that transaction. Confirm the category and account currencies, then try again.",
    "budget-details": "Check the budget name, category, amount and dates.",
    "budget-amount": "Enter a valid budget amount for its currency.",
    "budget-dates": "Choose a valid start date and end date. Custom budgets need both dates.",
    "budget-save": "We couldn’t save that budget. Choose an active expense category and try again.",
    "savings-details": "Check the savings goal details and try again.",
    "savings-amount": "Enter a valid target amount for the selected currency.",
    "savings-save": "We couldn’t create the goal. Choose an active savings account in the same currency.",
    "contribution-details": "Check the contribution amount, date and note.",
    "contribution-account": "Choose an active source account in the same currency as the savings goal.",
    "contribution-amount": "Enter a valid contribution amount.",
    "contribution-save": "We couldn’t record that contribution. Confirm the source account currency and try again.",
    "debt-details": "Check the debt name, direction, amount, rate and dates.",
    "debt-amount": "Enter a valid original amount for that currency.",
    "debt-dates": "The due date must be on or after the start date.",
    "debt-save": "We couldn’t save that debt. Check the details and try again.",
    "debt-payment-details": "Check the payment account, date and amounts.",
    "debt-select": "Choose an active debt and try again.",
    "debt-payment-amount": "Enter principal, interest or both. The total must be greater than zero.",
    "debt-interest-category": "Choose an income or expense category for the interest amount.",
    "debt-payment-save": "We couldn’t record the payment. Check the account currency, outstanding principal and interest category.",
  };
  return code ? messages[code] : undefined;
}

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const { supabase, workspaceId, userId } = await requireWorkspaceContext();
  const [{ data: workspace, error: workspaceError }, { data: preferences, error: preferencesError }, { data: accounts, error: accountError }, { data: categories, error: categoryError }, { data: balances, error: balanceError }] = await Promise.all([
    supabase.from("workspaces").select("default_currency,timezone").eq("id", workspaceId).maybeSingle(),
    supabase.from("user_preferences").select("currency,timezone").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("financial_accounts").select("id,name,account_type,currency,is_active,created_at").eq("workspace_id", workspaceId).eq("is_active", true).order("created_at"),
    supabase.from("financial_categories").select("id,name,category_type,color").eq("workspace_id", workspaceId).eq("is_active", true).order("display_order"),
    supabase.from("financial_account_balances").select("account_id,balance_minor").eq("workspace_id", workspaceId),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const currency = (preferences?.currency ?? workspace?.default_currency ?? "NGN").trim();
  const today = localDateInTimezone(timezone);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [{ data: monthlyRows, error: monthlyError }, { data: transactions, error: transactionError }] = await Promise.all([
    supabase.rpc("financial_monthly_summary", { target_workspace: workspaceId, target_month: monthStart, target_currency: currency }),
    supabase.from("financial_transactions").select("id,transaction_type,source_account_id,destination_account_id,category_id,debt_id,principal_minor,interest_minor,currency,amount_minor,occurred_on,description,created_at")
      .eq("workspace_id", workspaceId).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(20),
  ]);
  const [{ data: budgetProgress, error: budgetError }, { data: savingsGoals, error: savingsError }, { data: debts, error: debtError }] = await Promise.all([
    supabase.rpc("budget_current_progress", { target_workspace: workspaceId, target_date: today }),
    supabase.from("savings_goals").select("id,title,description,target_amount_minor,currency,target_account_id,deadline")
      .eq("workspace_id", workspaceId).eq("is_active", true).order("created_at", { ascending: false }),
    supabase.from("debt_balances").select("debt_id,name,counterparty,direction,original_amount_minor,currency,annual_interest_rate,starts_on,due_on,is_active,outstanding_minor")
      .eq("workspace_id", workspaceId).eq("is_active", true).order("due_on", { ascending: true, nullsFirst: false }),
  ]);

  const balanceByAccount = new Map((balances ?? []).map((item) => [item.account_id, Number(item.balance_minor)]));
  const accountById = new Map((accounts ?? []).map((item) => [item.id, item]));
  const categoryById = new Map((categories ?? []).map((item) => [item.id, item]));
  const debtById = new Map((debts ?? []).map((item) => [item.debt_id, item]));
  const monthly = monthlyRows?.[0];
  const incomeMinor = Number(monthly?.total_income_minor ?? 0);
  const expenseMinor = Number(monthly?.total_expense_minor ?? 0);
  const assetsMinor = (accounts ?? []).filter((account) => account.currency.trim() === currency)
    .reduce((total, account) => total + (balanceByAccount.get(account.id) ?? 0), 0);
  const liabilitiesMinor = (debts ?? []).filter((debt) => debt.currency.trim() === currency && debt.direction === "payable")
    .reduce((total, debt) => total + Number(debt.outstanding_minor), 0);
  const receivablesMinor = (debts ?? []).filter((debt) => debt.currency.trim() === currency && debt.direction === "receivable")
    .reduce((total, debt) => total + Number(debt.outstanding_minor), 0);
  const error = errorMessage(typeof params.error === "string" ? params.error : undefined);
  const dataError = Boolean(workspaceError || preferencesError || accountError || categoryError || balanceError || monthlyError || transactionError || budgetError || savingsError || debtError);
  const expenseCategories = categories?.filter((item) => item.category_type === "expense") ?? [];
  const incomeCategories = categories?.filter((item) => item.category_type === "income") ?? [];
  const savingsAccounts = accounts?.filter((account) => account.account_type === "savings") ?? [];
  const availableSavingsAccounts = savingsAccounts.filter((account) => !savingsGoals?.some((goal) => goal.target_account_id === account.id));

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14">
      <div className="mx-auto max-w-6xl">
        <WorkspaceHeader/>
        {dataError && <DataLoadNotice className="mt-5"/>}
        <section className="mt-9 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]">Clarity with your money</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Finance</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Accounts and activity in one private ledger.</p></div>
          <span className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 py-2 text-[13px] text-[var(--muted)]">{new Intl.DateTimeFormat("en-NG", { timeZone: timezone, month: "long", year: "numeric" }).format(new Date())} · {currency}</span>
        </section>

        {error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{error}</p>}
        {params["account-created"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Account created. Your opening balance is ready in the ledger.</p>}
        {params["transaction-recorded"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Transaction recorded and account balances updated.</p>}
        {params["budget-created"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Budget created. Spending will be measured from actual expense entries.</p>}
        {params["savings-created"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Savings goal created and linked to its savings account.</p>}
        {params.contributed && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Contribution recorded as a transfer between your accounts.</p>}
        {params["debt-created"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Debt added. Its opening balance is tracked separately from account cash.</p>}
        {params["debt-payment-recorded"] && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">Payment recorded. Principal reduced the balance; interest was categorized separately.</p>}

        <section aria-label="Monthly overview" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#edf2eb] text-[var(--forest)]"><ArrowDownLeft size={18}/></span><p className="text-[14px] font-medium text-[var(--muted)]">Income this month <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px] text-[var(--forest)]">{monthlyError ? "—" : moneyFromMinor(incomeMinor, currency)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#fbefea] text-[#925344]"><ArrowUpRight size={18}/></span><p className="text-[14px] font-medium text-[var(--muted)]">Expenses this month <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px] text-[var(--forest)]">{monthlyError ? "—" : moneyFromMinor(expenseMinor, currency)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#f3f0e8] text-[#765f2c]"><Wallet size={18}/></span><p className="text-[14px] font-medium text-[var(--muted)]">Account balances <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px] text-[var(--forest)]">{accountError || balanceError ? "—" : moneyFromMinor(assetsMinor, currency)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#fbefea] text-[#925344]"><Landmark size={18}/></span><p className="text-[14px] font-medium text-[var(--muted)]">You owe <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px] text-[var(--forest)]">{debtError ? "—" : moneyFromMinor(liabilitiesMinor, currency)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#edf2eb] text-[var(--forest)]"><ArrowDownLeft size={18}/></span><p className="text-[14px] font-medium text-[var(--muted)]">Owed to you <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px] text-[var(--forest)]">{debtError ? "—" : moneyFromMinor(receivablesMinor, currency)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--forest)] p-5 text-white sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-white/10 text-[var(--gold)]"><ArrowLeftRight size={18}/></span><p className="text-[14px] font-medium text-white/70">Cash after recorded debt <span className="text-[12px]">({currency})</span></p></div><p className="mt-4 font-serif text-[30px]">{debtError || accountError || balanceError ? "—" : moneyFromMinor(assetsMinor + receivablesMinor - liabilitiesMinor, currency)}</p></article>
        </section>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.3fr_.9fr]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]">Your accounts</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Where your money lives.</h2></div><Landmark size={20} className="text-[#9b8245]"/></div>
              {accountError || balanceError ? <DataLoadNotice className="mt-5"/> : accounts?.length ? <div className="mt-5 grid gap-3 sm:grid-cols-2">{accounts.map((account) => <article key={account.id} className="rounded-xl border border-[var(--line)] bg-white/60 p-4"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-[#edf2eb] text-[var(--forest)]"><Wallet size={16}/></span><div className="min-w-0"><h3 className="truncate text-[15px] font-semibold text-[var(--charcoal)]">{account.name}</h3><p className="mt-0.5 text-[13px] text-[var(--muted)]">{typeName(account.account_type)} · {account.currency.trim()}</p></div></div><p className="mt-4 font-serif text-[23px] text-[var(--forest)]">{moneyFromMinor(balanceByAccount.get(account.id) ?? 0, account.currency.trim())}</p></article>)}</div> : <div className="mt-5 rounded-xl border border-dashed border-[var(--line)] p-6 text-center"><h3 className="font-serif text-[19px] text-[var(--forest)]">Start with an account.</h3><p className="mt-2 text-[14px] text-[var(--muted)]">Add a bank, wallet or cash account, then record activity against it.</p></div>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]">Spending plan</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Budgets in progress.</h2></div><span className="text-[13px] text-[var(--muted)]">Actual expense entries</span></div>
              {budgetError ? <DataLoadNotice className="mt-5"/> : budgetProgress?.length ? <div className="mt-5 space-y-4">{budgetProgress.map((budget) => {
                const spent = Number(budget.spent_minor);
                const limit = Number(budget.amount_minor);
                const percent = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
                const over = spent > limit;
                return <article key={budget.budget_id} className="rounded-xl border border-[var(--line)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-[15px] font-semibold text-[var(--charcoal)]">{budget.name}</h3><p className="mt-1 text-[13px] text-[var(--muted)]">{budget.category_name} · {budget.period} · {budget.period_starts_on} to {budget.period_ends_on}</p></div><span className={`text-[14px] font-semibold ${over ? "text-[#9a4438]" : "text-[var(--forest)]"}`}>{moneyFromMinor(spent, budget.currency.trim())} spent</span></div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#ecebe4]"><div className={`h-full rounded-full ${over ? "bg-[#b85b4c]" : "bg-[#6f9271]"}`} style={{ width: `${percent}%` }}/></div>
                  <p className={`mt-2 text-[13px] ${over ? "text-[#9a4438]" : "text-[var(--muted)]"}`}>{over ? `${moneyFromMinor(spent - limit, budget.currency.trim())} over` : `${moneyFromMinor(limit - spent, budget.currency.trim())} remaining`} of {moneyFromMinor(limit, budget.currency.trim())}</p>
                </article>;
              })}</div> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-5 text-center text-[14px] text-[var(--muted)]">No active budgets for today. Add one to compare the plan with recorded spending.</p>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]">Savings</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Progress backed by real money.</h2></div><Wallet size={19} className="text-[#9b8245]"/></div>
              {savingsError || balanceError ? <DataLoadNotice className="mt-5"/> : savingsGoals?.length ? <div className="mt-5 space-y-4">{savingsGoals.map((goal) => {
                const target = Number(goal.target_amount_minor);
                const saved = Math.max(0, balanceByAccount.get(goal.target_account_id) ?? 0);
                const percent = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
                const sources = (accounts ?? []).filter((account) => account.id !== goal.target_account_id && account.currency.trim() === goal.currency.trim());
                return <article key={goal.id} className="rounded-xl border border-[var(--line)] p-4">
                  <div className="flex items-start justify-between gap-3"><div><h3 className="text-[16px] font-semibold text-[var(--charcoal)]">{goal.title}</h3><p className="mt-1 text-[13px] text-[var(--muted)]">{goal.description || "Savings goal"}{goal.deadline ? ` · By ${goal.deadline}` : ""}</p></div><span className="shrink-0 text-[13px] font-semibold text-[var(--forest)]">{percent}%</span></div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#ecebe4]"><div className="h-full rounded-full bg-[#9b8245]" style={{ width: `${percent}%` }}/></div>
                  <p className="mt-2 text-[13px] text-[var(--muted)]">{moneyFromMinor(saved, goal.currency.trim())} of {moneyFromMinor(target, goal.currency.trim())} · account balance</p>
                  {sources.length ? <details className="mt-3"><summary className="cursor-pointer text-[13px] font-semibold text-[var(--forest)]">Add a contribution</summary><form action={recordSavingsContributionAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="requestKey" value={randomUUID()}/><input type="hidden" name="goalId" value={goal.id}/>
                    <label className="block text-[13px] font-medium">From account<select name="sourceAccount" required className="form-input">{sources.map((account)=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
                    <label className="block text-[13px] font-medium">Amount<input name="amount" type="number" min="0.01" step="any" required placeholder="0.00" className="form-input"/></label>
                    <label className="block text-[13px] font-medium">Date<input name="contributedOn" type="date" required defaultValue={today} className="form-input"/></label>
                    <label className="block text-[13px] font-medium">Note <span className="font-normal text-[var(--muted)]">(optional)</span><input name="note" maxLength={500} className="form-input"/></label>
                    <button className="rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white sm:col-span-2">Move money into savings</button>
                  </form></details> : <p className="mt-3 text-[13px] text-[var(--muted)]">Add another {goal.currency.trim()} account to contribute to this goal.</p>}
                </article>;
              })}</div> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-5 text-center text-[14px] text-[var(--muted)]">No savings goals yet. Link a goal to a savings account to track its real balance.</p>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]">Borrowed and lent</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">Debt and repayments.</h2></div><Landmark size={19} className="text-[#9b8245]"/></div>
              {debts?.length ? <div className="mt-5 space-y-4">{debts.map((debt) => {
                const outstanding = Math.max(0, Number(debt.outstanding_minor));
                const original = Number(debt.original_amount_minor);
                const repaidPercent = original > 0 ? Math.min(100, Math.round(((original - outstanding) / original) * 100)) : 0;
                const paymentAccounts = (accounts ?? []).filter((account) => account.currency.trim() === debt.currency.trim());
                const interestCategories = debt.direction === "payable" ? expenseCategories : incomeCategories;
                const status = outstanding === 0 ? "Settled" : debt.due_on && debt.due_on < today ? "Overdue" : debt.direction === "payable" ? "You owe" : "Owed to you";
                return <article key={debt.debt_id} className="rounded-xl border border-[var(--line)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-[16px] font-semibold text-[var(--charcoal)]">{debt.name}</h3><p className="mt-1 text-[13px] text-[var(--muted)]">{debt.direction === "payable" ? "Borrowed" : "Lent"}{debt.counterparty ? ` · ${debt.counterparty}` : ""} · {Number(debt.annual_interest_rate)}% annual rate</p></div><span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${status === "Overdue" ? "bg-[#fff0ec] text-[#9a4438]" : status === "Settled" ? "bg-[#edf5ec] text-[#426743]" : "bg-[#f3f0e8] text-[#765f2c]"}`}>{status}</span></div>
                  <p className="mt-4 font-serif text-[24px] text-[var(--forest)]">{moneyFromMinor(outstanding, debt.currency.trim())}<span className="ml-2 font-sans text-[13px] text-[var(--muted)]">outstanding</span></p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#ecebe4]"><div className="h-full rounded-full bg-[#789174]" style={{ width: `${repaidPercent}%` }}/></div>
                  <p className="mt-2 text-[13px] text-[var(--muted)]">{moneyFromMinor(original - outstanding, debt.currency.trim())} principal settled of {moneyFromMinor(original, debt.currency.trim())}{debt.due_on ? ` · Due ${debt.due_on}` : ""}</p>
                  {outstanding > 0 && paymentAccounts.length ? <details className="mt-3"><summary className="cursor-pointer text-[13px] font-semibold text-[var(--forest)]">Record {debt.direction === "payable" ? "repayment" : "collection"}</summary><form action={recordDebtPaymentAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="requestKey" value={randomUUID()}/><input type="hidden" name="debtId" value={debt.debt_id}/>
                    <label className="block text-[13px] font-medium sm:col-span-2">Cash account<select name="sourceAccount" required className="form-input">{paymentAccounts.map((account)=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
                    <label className="block text-[13px] font-medium">Principal<input name="principalAmount" type="number" min="0" step="any" defaultValue="0" required className="form-input"/></label>
                    <label className="block text-[13px] font-medium">Interest<input name="interestAmount" type="number" min="0" step="any" defaultValue="0" required className="form-input"/></label>
                    <label className="block text-[13px] font-medium sm:col-span-2">Interest {debt.direction === "payable" ? "expense" : "income"} category <span className="font-normal text-[var(--muted)]">(required when interest is above zero)</span><select name="interestCategory" className="form-input"><option value="">No interest</option>{interestCategories.map((category)=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                    <label className="block text-[13px] font-medium">Date<input name="paidOn" type="date" required defaultValue={today} className="form-input"/></label>
                    <label className="block text-[13px] font-medium">Note <span className="font-normal text-[var(--muted)]">(optional)</span><input name="note" maxLength={500} className="form-input"/></label>
                    <button className="rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white sm:col-span-2">Save {debt.direction === "payable" ? "repayment" : "collection"}</button>
                  </form></details> : outstanding > 0 ? <p className="mt-3 text-[13px] text-[var(--muted)]">Add an active {debt.currency.trim()} account before recording a payment.</p> : null}
                </article>;
              })}</div> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-5 text-center text-[14px] text-[var(--muted)]">No debts recorded. Add money borrowed or lent to track the outstanding principal.</p>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-[12px] font-semibold uppercase tracking-[.16em] text-[var(--muted)]">Recent activity</p><h2 className="mt-1 font-serif text-[23px] text-[var(--forest)]">The latest entries.</h2></div><ArrowLeftRight size={19} className="text-[#9b8245]"/></div>
              {transactionError ? <DataLoadNotice className="mt-5"/> : transactions?.length ? <ul className="mt-4 divide-y divide-[var(--line)]">{transactions.map((transaction) => {
                const source = accountById.get(transaction.source_account_id);
                const destination = transaction.destination_account_id ? accountById.get(transaction.destination_account_id) : null;
                const category = transaction.category_id ? categoryById.get(transaction.category_id) : null;
                const debt = transaction.debt_id ? debtById.get(transaction.debt_id) : null;
                const sign = transaction.transaction_type === "income" || debt?.direction === "receivable" ? "+" : transaction.transaction_type === "expense" || debt?.direction === "payable" ? "−" : "";
                const detail = debt
                  ? `${debt.direction === "payable" ? "Debt repayment" : "Debt collection"} · principal ${moneyFromMinor(Number(transaction.principal_minor ?? 0), transaction.currency.trim())} · interest ${moneyFromMinor(Number(transaction.interest_minor ?? 0), transaction.currency.trim())}`
                  : transaction.transaction_type === "transfer" ? `${source?.name ?? "Account"} → ${destination?.name ?? "Account"}` : `${category?.name ?? "Uncategorised"} · ${source?.name ?? "Account"}`;
                const amountClass = transaction.transaction_type === "income" || debt?.direction === "receivable" ? "text-[#426743]" : transaction.transaction_type === "expense" || debt?.direction === "payable" ? "text-[#925344]" : "text-[var(--charcoal)]";
                return <li key={transaction.id} className="flex items-center justify-between gap-3 py-3.5"><div className="min-w-0"><p className="truncate text-[15px] font-medium text-[var(--charcoal)]">{transaction.description}</p><p className="mt-1 truncate text-[13px] text-[var(--muted)]">{detail} · {new Intl.DateTimeFormat("en-NG", { timeZone: timezone, dateStyle: "medium" }).format(new Date(`${transaction.occurred_on}T12:00:00`))}</p></div><span className={`shrink-0 text-[15px] font-semibold ${amountClass}`}>{sign}{moneyFromMinor(Number(transaction.amount_minor), transaction.currency.trim())}</span></li>;
              })}</ul> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-[14px] text-[var(--muted)]">No transactions yet. Add your first entry to see real cash flow here.</p>}
            </section>
          </div>

          <aside className="space-y-6">
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[23px] text-[var(--forest)]">Add an account</h2><p className="mt-1 text-[14px] text-[var(--muted)]">Enter the current starting balance for this account.</p>
              <form action={createFinancialAccountAction} className="mt-4 space-y-3">
                <label className="block text-[13px] font-medium">Account name<input name="name" required minLength={2} maxLength={80} placeholder="Everyday bank account" className="form-input"/></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Type<select name="accountType" className="form-input"><option value="bank">Bank</option><option value="cash">Cash</option><option value="mobile_wallet">Mobile wallet</option><option value="savings">Savings</option><option value="other">Other</option></select></label><label className="block text-[13px] font-medium">Currency<input name="currency" required pattern="[A-Za-z]{3}" maxLength={3} defaultValue={currency} className="form-input uppercase"/></label></div>
                <label className="block text-[13px] font-medium">Opening balance<input name="openingBalance" type="number" min="0" step="any" defaultValue="0" required className="form-input"/></label>
                <label className="block text-[13px] font-medium">Institution <span className="font-normal text-[var(--muted)]">(optional)</span><input name="institutionName" maxLength={100} placeholder="Bank or provider" className="form-input"/></label>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">Save account</button>
              </form>
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[23px] text-[var(--forest)]">Plan a budget</h2><p className="mt-1 text-[14px] text-[var(--muted)]">Choose an expense category. Spending is calculated from real entries.</p>
              {expenseCategories.length ? <form action={createBudgetAction} className="mt-4 space-y-3">
                <input type="hidden" name="requestKey" value={randomUUID()}/>
                <label className="block text-[13px] font-medium">Budget name<input name="name" required minLength={2} maxLength={100} placeholder="Monthly food" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Expense category<select name="categoryId" required className="form-input">{expenseCategories.map((category)=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Amount<input name="amount" type="number" min="0.01" step="any" required placeholder="0.00" className="form-input"/></label><label className="block text-[13px] font-medium">Currency<input name="currency" required pattern="[A-Za-z]{3}" maxLength={3} defaultValue={currency} className="form-input uppercase"/></label></div>
                <label className="block text-[13px] font-medium">Period<select name="period" className="form-input"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="daily">Daily</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option><option value="custom">Custom dates</option></select></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Starts<input name="startsOn" type="date" required defaultValue={today} className="form-input"/></label><label className="block text-[13px] font-medium">Ends <span className="font-normal text-[var(--muted)]">(custom)</span><input name="endsOn" type="date" className="form-input"/></label></div>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white">Create budget</button>
              </form> : <p className="mt-4 rounded-xl bg-[#f5f3ed] p-4 text-[14px] text-[var(--muted)]">Expense categories will appear here once your categories are set up.</p>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[23px] text-[var(--forest)]">Create a savings goal</h2><p className="mt-1 text-[14px] text-[var(--muted)]">A goal tracks the balance of a dedicated savings account.</p>
              {availableSavingsAccounts.length ? <form action={createSavingsGoalAction} className="mt-4 space-y-3">
                <input type="hidden" name="requestKey" value={randomUUID()}/>
                <label className="block text-[13px] font-medium">Goal title<input name="title" required minLength={2} maxLength={120} placeholder="Emergency fund" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Description <span className="font-normal text-[var(--muted)]">(optional)</span><textarea name="description" maxLength={2000} rows={2} className="form-input"/></label>
                <label className="block text-[13px] font-medium">Savings account<select name="targetAccount" required className="form-input">{availableSavingsAccounts.map((account)=><option key={account.id} value={account.id}>{account.name} · {account.currency.trim()}</option>)}</select></label>
                <label className="block text-[13px] font-medium">Target amount<input name="targetAmount" type="number" min="0.01" step="any" required placeholder="0.00" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Deadline <span className="font-normal text-[var(--muted)]">(optional)</span><input name="deadline" type="date" className="form-input"/></label>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white">Create savings goal</button>
              </form> : <p className="mt-4 rounded-xl bg-[#f5f3ed] p-4 text-[14px] text-[var(--muted)]">Create an unused Savings account to link a goal to real account activity.</p>}
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[23px] text-[var(--forest)]">Add a debt</h2><p className="mt-1 text-[14px] text-[var(--muted)]">Use the current outstanding balance. Interest is only recorded with payments; it is not accrued automatically.</p>
              <form action={createDebtAction} className="mt-4 space-y-3">
                <input type="hidden" name="requestKey" value={randomUUID()}/>
                <label className="block text-[13px] font-medium">Debt name<input name="name" required minLength={2} maxLength={120} placeholder="Personal loan" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Direction<select name="direction" className="form-input"><option value="payable">I borrowed · I owe</option><option value="receivable">I lent · owed to me</option></select></label>
                <label className="block text-[13px] font-medium">Person or organisation <span className="font-normal text-[var(--muted)]">(optional)</span><input name="counterparty" maxLength={120} className="form-input"/></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Starting balance<input name="originalAmount" type="number" min="0.01" step="any" required className="form-input"/></label><label className="block text-[13px] font-medium">Currency<input name="currency" required pattern="[A-Za-z]{3}" maxLength={3} defaultValue={currency} className="form-input uppercase"/></label></div>
                <label className="block text-[13px] font-medium">Annual interest rate (%)<input name="annualInterestRate" type="number" min="0" max="100" step="0.0001" defaultValue="0" required className="form-input"/></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Started<input name="startsOn" type="date" required defaultValue={today} className="form-input"/></label><label className="block text-[13px] font-medium">Due <span className="font-normal text-[var(--muted)]">(optional)</span><input name="dueOn" type="date" className="form-input"/></label></div>
                <label className="block text-[13px] font-medium">Notes <span className="font-normal text-[var(--muted)]">(optional)</span><textarea name="notes" maxLength={2000} rows={2} className="form-input"/></label>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white">Save debt</button>
              </form>
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-[23px] text-[var(--forest)]">Record activity</h2><p className="mt-1 text-[14px] text-[var(--muted)]">Transfers move money between accounts without counting as income or expense.</p>
              {accounts?.length ? <form action={recordFinancialTransactionAction} className="mt-4 space-y-3">
                <input type="hidden" name="requestKey" value={randomUUID()}/>
                <label className="block text-[13px] font-medium">Type<select name="transactionType" className="form-input"><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option></select></label>
                <label className="block text-[13px] font-medium">From account<select name="sourceAccountId" required className="form-input">{accounts.map((account)=><option key={account.id} value={account.id}>{account.name} · {account.currency.trim()}</option>)}</select></label>
                <label className="block text-[13px] font-medium">To account <span className="font-normal text-[var(--muted)]">(transfers)</span><select name="destinationAccountId" className="form-input"><option value="">Not a transfer</option>{accounts.map((account)=><option key={account.id} value={account.id}>{account.name} · {account.currency.trim()}</option>)}</select></label>
                <label className="block text-[13px] font-medium">Category <span className="font-normal text-[var(--muted)]">(income or expense)</span><select name="categoryId" className="form-input"><option value="">No category</option>{categories?.map((category)=><option key={category.id} value={category.id}>{category.name} · {category.category_type}</option>)}</select></label>
                <div className="grid grid-cols-2 gap-3"><label className="block text-[13px] font-medium">Amount<input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00" className="form-input"/></label><label className="block text-[13px] font-medium">Date<input name="occurredOn" type="date" required defaultValue={today} className="form-input"/></label></div>
                <label className="block text-[13px] font-medium">Description<input name="description" required minLength={2} maxLength={160} placeholder="What was this for?" className="form-input"/></label>
                <label className="block text-[13px] font-medium">Notes <span className="font-normal text-[var(--muted)]">(optional)</span><textarea name="notes" maxLength={2000} rows={2} className="form-input"/></label>
                <label className="block text-[13px] font-medium">Reference <span className="font-normal text-[var(--muted)]">(optional)</span><input name="reference" maxLength={120} className="form-input"/></label>
                <button className="w-full rounded-xl bg-[var(--forest)] px-4 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)]">Save transaction</button>
              </form> : <p className="mt-4 rounded-xl bg-[#f5f3ed] p-4 text-[14px] text-[var(--muted)]">Create an account before recording income, expenses or transfers.</p>}
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
