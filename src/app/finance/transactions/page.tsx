import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { reverseFinancialTransactionAction } from "@/app/actions/finance";
import { createFinancialAccountAction, createFinancialCategoryAction, recordFinancialTransactionAction, removeFinancialAccountAction } from "@/app/actions/finance";
import { DataLoadNotice } from "@/components/data-load-notice";
import { FinanceNavigation } from "@/components/finance-navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";
import { moneyFromMinor } from "@/lib/finance/money";

export const dynamic = "force-dynamic";
const pageSize = 10;
type TransactionParams = Promise<{ q?: string; type?: string; account?: string; from?: string; to?: string; page?: string; reversed?: string; recorded?: string; "account-created"?: string; "account-removed"?: string; "category-created"?: string; error?: string; code?: string }>;

function isDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default async function TransactionsPage({ searchParams }: { searchParams: TransactionParams }) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: accounts, error: accountError }, { data: categories, error: categoryError }, { data: workspace, error: workspaceError }, { data: preferences, error: preferenceError }, { data: balances, error: balanceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("financial_accounts").select("id,name,currency,is_active").eq("workspace_id", workspaceId).order("name"),
    supabase.from("financial_categories").select("id,name,category_type").eq("workspace_id", workspaceId).order("name"),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
    supabase.from("user_preferences").select("timezone,currency").maybeSingle(),
    supabase.from("financial_account_balances").select("account_id,balance_minor").eq("workspace_id",workspaceId),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
  const activeAccounts = accounts?.filter((account) => account.is_active) ?? [];
  const defaultCurrency = (preferences?.currency ?? "NGN").trim();
  const query = (params.q ?? "").trim().replace(/[^a-zA-Z0-9\s-]/g, " ").replace(/\s+/g, " ").slice(0, 80);
  const typeFilter: "income" | "expense" | "transfer" | "" = ["income", "expense", "transfer"].includes(params.type ?? "") ? params.type as "income" | "expense" | "transfer" : "";
  const accountFilter = params.account && /^[0-9a-f-]{36}$/i.test(params.account) ? params.account : "";
  const from = isDate(params.from) ? params.from! : "";
  const to = isDate(params.to) ? params.to! : "";
  const pageNumber = Number(params.page ?? "1");
  const page = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  let transactionQuery = supabase.from("financial_transactions").select("id,transaction_type,source_account_id,destination_account_id,category_id,debt_id,principal_minor,interest_minor,reversal_of_id,currency,amount_minor,occurred_on,description,notes,reference,created_at", { count: "exact" })
    .eq("workspace_id", workspaceId).order("occurred_on", { ascending: false }).order("created_at", { ascending: false });
  if (query) transactionQuery = transactionQuery.ilike("description", `%${query}%`);
  if (typeFilter) transactionQuery = transactionQuery.eq("transaction_type", typeFilter);
  if (accountFilter) transactionQuery = transactionQuery.or(`source_account_id.eq.${accountFilter},destination_account_id.eq.${accountFilter}`);
  if (from) transactionQuery = transactionQuery.gte("occurred_on", from);
  if (to) transactionQuery = transactionQuery.lte("occurred_on", to);
  const transactionResult = await transactionQuery.range((page - 1) * pageSize, page * pageSize - 1);
  const transactions = transactionResult.data ?? [];
  const transactionIds = transactions.map((item) => item.id);
  const [{ data: reversals, error: reversalError }, { data: savingsLinks, error: savingsError }] = transactionIds.length ? await Promise.all([
    supabase.from("financial_transactions").select("id,reversal_of_id").eq("workspace_id", workspaceId).in("reversal_of_id", transactionIds),
    supabase.from("savings_contributions").select("transaction_id").eq("workspace_id", workspaceId).in("transaction_id", transactionIds),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const errors = Boolean(profileError || accountError || categoryError || workspaceError || preferenceError || balanceError || transactionResult.error || reversalError || savingsError);
  const accountById = new Map((accounts ?? []).map((item) => [item.id, item]));
  const categoryById = new Map((categories ?? []).map((item) => [item.id, item]));
  const reversedIds = new Set((reversals ?? []).map((item) => item.reversal_of_id).filter((id): id is string => Boolean(id)));
  const savingsTransactionIds = new Set((savingsLinks ?? []).map((item) => item.transaction_id));
  const count = transactionResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const filters = new URLSearchParams();
  if (query) filters.set("q", query);
  if (typeFilter) filters.set("type", typeFilter);
  if (accountFilter) filters.set("account", accountFilter);
  if (from) filters.set("from", from);
  if (to) filters.set("to", to);
  const filterString = filters.toString();
  const pageHref = (nextPage: number) => `/finance/transactions?${filterString ? `${filterString}&` : ""}page=${nextPage}`;
  const errorMessages: Record<string, string> = {
    invalid: "The transaction details were incomplete. Refresh and try again.",
    "transaction-details": "Check the transaction details and try again.",
    "transaction-amount": "Enter a valid amount for the selected account currency.",
    "account-select": "Choose an active account from your workspace.",
    "finance-migration": "The Finance database update is missing. Apply the latest Supabase migrations, then try again.",
    "finance-permission": "Supabase rejected permission to save this transaction. Check that the latest Finance migrations are applied to the linked project.",
    "finance-category": "The selected category does not match this transaction type, or it is no longer active. Refresh and choose a matching category.",
    "finance-account": "The selected account is no longer active or does not belong to this workspace. Refresh and choose an active account.",
    "finance-amount": "The amount was rejected. Check that it is positive and uses the decimal places allowed by the account currency.",
    "account-remove-confirm": "Confirm that you want to remove this account.",
    "account-remove": "We couldn’t remove that account. Refresh and try again.",
    category: "Choose a category for this income or expense.",
    "transaction-save": "We couldn’t save that transaction. Check the amount, account and category.",
    reverse: "The transaction could not be reversed. Linked debt and savings transactions need to be corrected in their own records.",
  };

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {errors && <DataLoadNotice className="mt-5"/>}
    {params.reversed && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">A reversing ledger transaction was recorded. The original remains in your history.</p>}
    {params["account-created"]&&<p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Account created. You can now record activity against it.</p>}
    {params["account-removed"]==="deleted"&&<p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Unused account permanently deleted.</p>}
    {params["account-removed"]==="archived"&&<p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Account removed from active use. Its transaction history is preserved, and any savings plan linked to it has been paused.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.reverse}{params.code&&<span className="ml-1">Database code: {params.code.slice(0,20)}.</span>}</p>}
    <section className="mt-9"><p className="text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]">Record it while it’s fresh</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Transactions</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Add income and expenses quickly. Savings movements are recorded from Savings as transfers.</p></section>
    <FinanceNavigation current="/finance/transactions"/>
    {params["recorded"]&&<p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Transaction saved. Finance summaries and budgets are updated.</p>}
    {params["category-created"]&&<p role="status" className="mt-4 rounded-xl bg-[#eaf3e8] px-4 py-3 text-sm text-[#355c3b]">Custom category added.</p>}
    {(params.error==="category-details"||params.error==="category-save")&&<p role="alert" className="mt-4 rounded-xl bg-[#fff0e8] px-4 py-3 text-sm text-[#9a5437]">Category could not be saved. Check the name and try a different one if it already exists.</p>}

    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6"><h2 className="font-serif text-2xl text-[var(--forest)]">Add income or expense</h2>{activeAccounts.length&&categories?.length?<form action={recordFinancialTransactionAction} className="mt-4 grid gap-3 sm:grid-cols-2"><input type="hidden" name="requestKey" value={randomUUID()}/><label className="text-sm font-medium">Type<select name="transactionType" className="form-input"><option value="expense">Expense</option><option value="income">Income</option></select></label><label className="text-sm font-medium">Category<select name="categoryId" className="form-input" required><option value="">Choose category</option>{categories.map((category)=><option key={category.id} value={category.id}>{category.name} · {category.category_type}</option>)}</select></label><label className="text-sm font-medium">Amount<input name="amount" type="number" min="0.01" step="any" className="form-input" placeholder="0.00" required/></label><label className="text-sm font-medium">Date<input name="occurredOn" type="date" defaultValue={today} className="form-input" required/></label><label className="text-sm font-medium sm:col-span-2">Account<select name="sourceAccountId" className="form-input" required>{activeAccounts.map((account)=><option key={account.id} value={account.id}>{account.name} · {account.currency.trim()}</option>)}</select></label><label className="text-sm font-medium sm:col-span-2">Description<input name="description" minLength={2} maxLength={160} className="form-input" placeholder="What was this for?" required/></label><button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-sm font-semibold text-white sm:col-span-2">Save transaction</button></form>:<p className="mt-3 text-sm text-[var(--muted)]">Add an active account and a category to start recording activity.</p>}</section>
      <div className="space-y-4"><details className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><summary className="cursor-pointer font-serif text-xl text-[var(--forest)]">Add an account</summary><p className="mt-2 text-sm text-[var(--muted)]">Use the opening balance from the day you start tracking.</p><form action={createFinancialAccountAction} className="mt-3 space-y-3"><label className="text-sm font-medium">Account name<input name="name" minLength={2} maxLength={80} className="form-input" placeholder="Main bank account" required/></label><label className="text-sm font-medium">Account type<select name="accountType" className="form-input"><option value="bank">Bank</option><option value="cash">Cash</option><option value="mobile_wallet">Mobile wallet</option><option value="savings">Savings</option><option value="other">Other</option></select></label><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Currency<input name="currency" defaultValue={defaultCurrency} pattern="[A-Za-z]{3}" maxLength={3} className="form-input uppercase" required/></label><label className="text-sm font-medium">Opening balance<input name="openingBalance" type="number" min="0" step="any" defaultValue="0" className="form-input" required/></label></div><button className="min-h-11 w-full rounded-xl border border-[var(--line)] text-sm font-semibold text-[var(--forest)]">Save account</button></form></details>
        <details className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><summary className="cursor-pointer font-serif text-xl text-[var(--forest)]">Create a category</summary><p className="mt-2 text-sm text-[var(--muted)]">Make your income or expense labels fit the way you manage money.</p><form action={createFinancialCategoryAction} className="mt-3 space-y-3"><label className="text-sm font-medium">Category name<input name="name" minLength={2} maxLength={60} className="form-input" placeholder="Transport" required/></label><label className="text-sm font-medium">Used for<select name="categoryType" className="form-input"><option value="expense">Expense</option><option value="income">Income</option></select></label><label className="text-sm font-medium">Color<input name="color" type="color" defaultValue="#65836a" className="form-input h-12 p-1"/></label><button className="min-h-11 w-full rounded-xl border border-[var(--line)] text-sm font-semibold text-[var(--forest)]">Add category</button></form></details></div>
    </div>
    {accounts&&accounts.length>0&&<section className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5"><div><h2 className="font-serif text-xl text-[var(--forest)]">Your accounts</h2><p className="mt-1 text-xs text-[var(--muted)]">Remove an account when you no longer use it. Accounts with activity are archived so the ledger stays intact.</p></div><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{accounts.map((account)=><article key={account.id} className="rounded-xl bg-[var(--background)] p-3"><div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[var(--charcoal)]">{account.name}</p><p className="text-xs text-[var(--muted)]">{account.currency.trim()} · {account.is_active?"Active":"Archived"}</p></div><p className="shrink-0 text-sm font-semibold text-[var(--forest)]">{moneyFromMinor(Number(balances?.find((entry)=>entry.account_id===account.id)?.balance_minor??0),account.currency.trim())}</p></div>{account.is_active&&<form action={removeFinancialAccountAction} className="mt-3 border-t border-[var(--line)] pt-3"><input type="hidden" name="accountId" value={account.id}/><label className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--muted)]"><input type="checkbox" name="confirm" value="yes" required className="mt-0.5 size-4 shrink-0 accent-[var(--forest)]"/><span>Confirm removal. Saved activity stays in history; linked savings plans will be paused.</span></label><button className="mt-2 min-h-9 rounded-lg border border-[#e7d4d0] px-3 text-xs font-semibold text-[#8c554b]">Remove account</button></form>}</article>)}</div></section>}

    <form method="get" className="mt-6 grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:grid-cols-2 xl:grid-cols-[1fr_140px_180px_145px_145px_auto] xl:items-end">
      <label className="block text-[12px] font-medium">Description<input name="q" defaultValue={query} maxLength={80} className="form-input" placeholder="Search transaction"/></label>
      <label className="block text-[12px] font-medium">Type<select name="type" defaultValue={typeFilter} className="form-input"><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select></label>
      <label className="block text-[12px] font-medium">Account<select name="account" defaultValue={accountFilter} className="form-input"><option value="">All accounts</option>{accounts?.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <label className="block text-[12px] font-medium">From<input name="from" type="date" defaultValue={from} className="form-input"/></label><label className="block text-[12px] font-medium">To<input name="to" type="date" defaultValue={to} className="form-input"/></label>
      <button className="min-h-11 rounded-xl bg-[var(--forest)] px-4 text-[13px] font-semibold text-white">Filter</button>
    </form>

    {transactionResult.error ? <DataLoadNotice className="mt-5"/> : transactions.length ? <section aria-label="Transaction records" className="mt-4 space-y-3">{transactions.map((transaction) => {
      const source = accountById.get(transaction.source_account_id);
      const destination = transaction.destination_account_id ? accountById.get(transaction.destination_account_id) : null;
      const category = transaction.category_id ? categoryById.get(transaction.category_id) : null;
      const isReversed = reversedIds.has(transaction.id);
      const isReversal = Boolean(transaction.reversal_of_id);
      const linkedSavings = savingsTransactionIds.has(transaction.id);
      const canReverse = !isReversal && !isReversed && !transaction.debt_id && !linkedSavings;
      const Icon = transaction.transaction_type === "income" ? ArrowDownLeft : transaction.transaction_type === "expense" ? ArrowUpRight : ArrowLeftRight;
      return <article key={transaction.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf2eb] text-[var(--forest)]"><Icon size={18}/></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#f3f0e8] px-2.5 py-1 text-[11px] font-medium text-[#765f2c]">{isReversal ? "Reversal" : transaction.transaction_type}</span>{isReversed && <span className="rounded-full bg-[#fff1ed] px-2.5 py-1 text-[11px] font-medium text-[#914638]">Reversed</span>}<time className="text-[12px] text-[var(--muted)]" dateTime={transaction.occurred_on}>{new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${transaction.occurred_on}T00:00:00Z`))}</time></div><h2 className="mt-2 truncate text-[16px] font-semibold text-[var(--charcoal)]">{transaction.description}</h2><p className="mt-1 text-[13px] text-[var(--muted)]">{source?.name ?? "Account"}{destination ? ` → ${destination.name}` : ""}{category ? ` · ${category.name}` : transaction.debt_id ? " · Debt payment" : ""}</p>{transaction.reference && <p className="mt-1 break-all text-[11px] text-[var(--muted)]">Reference: {transaction.reference}</p>}</div></div><p className={`shrink-0 font-serif text-[22px] ${transaction.transaction_type === "income" ? "text-[var(--forest)]" : transaction.transaction_type === "expense" ? "text-[#925344]" : "text-[var(--charcoal)]"}`}>{moneyFromMinor(Number(transaction.amount_minor), transaction.currency.trim())}</p></div>
        {canReverse ? <details className="mt-4 border-t border-[var(--line)] pt-3"><summary className="cursor-pointer text-[13px] font-medium text-[#8c554b]">Correct this transaction</summary><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">This creates an equal and opposite ledger entry. The original record is preserved. After reversing, record the corrected transaction from the Finance page.</p><form action={reverseFinancialTransactionAction} className="mt-3 grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end"><input type="hidden" name="transactionId" value={transaction.id}/><input type="hidden" name="requestKey" value={randomUUID()}/><label className="block text-[12px] font-medium">Reversal date<input name="occurredOn" type="date" defaultValue={today} required className="form-input"/></label><label className="block text-[12px] font-medium">Reason <span className="font-normal text-[var(--muted)]">(optional)</span><input name="notes" maxLength={2000} className="form-input" placeholder="Why are you correcting it?"/></label><button className="min-h-11 rounded-xl border border-[#e7d4d0] px-4 text-[13px] font-semibold text-[#8c554b]">Reverse transaction</button></form></details> : transaction.debt_id || linkedSavings ? <p className="mt-4 border-t border-[var(--line)] pt-3 text-[12px] text-[var(--muted)]">Correct this from the linked {transaction.debt_id ? "debt payment" : "savings contribution"} record to keep its balance in sync.</p> : null}
      </article>;
    })}</section> : <div className="mt-4 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--paper)] p-8 text-center"><h2 className="font-serif text-xl text-[var(--forest)]">No transactions match this view.</h2><p className="mt-2 text-[14px] text-[var(--muted)]">Clear a filter or record a transaction from the Finance page.</p></div>}
    {!transactionResult.error && count > 0 && <p className="mt-5 text-center text-[12px] text-[var(--muted)]">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)} of {count} transactions</p>}
    {!transactionResult.error && totalPages > 1 && <nav aria-label="Transaction pages" className="mt-3 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-3 sm:px-4"><span className="text-[12px] text-[var(--muted)]">Page {page} of {totalPages}</span><div className="flex gap-2">{page > 1 && <Link href={pageHref(page - 1)} className="flex min-h-10 items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[12px] text-[var(--forest)]"><ChevronLeft size={14}/> Previous</Link>}{page < totalPages && <Link href={pageHref(page + 1)} className="flex min-h-10 items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[12px] text-[var(--forest)]">Next <ChevronRight size={14}/></Link>}</div></nav>}
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
