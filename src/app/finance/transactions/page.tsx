import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { reverseFinancialTransactionAction } from "@/app/actions/finance";
import { DataLoadNotice } from "@/components/data-load-notice";
import { WorkspaceHeader } from "@/components/workspace-header";
import { localDateInTimezone, requireWorkspaceContext } from "@/lib/workspace-context";
import { moneyFromMinor } from "@/lib/finance/money";

export const dynamic = "force-dynamic";
const pageSize = 25;
type TransactionParams = Promise<{ q?: string; type?: string; account?: string; from?: string; to?: string; page?: string; reversed?: string; error?: string }>;

function isDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default async function TransactionsPage({ searchParams }: { searchParams: TransactionParams }) {
  const params = await searchParams;
  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: profile, error: profileError }, { data: accounts, error: accountError }, { data: categories, error: categoryError }, { data: workspace, error: workspaceError }, { data: preferences, error: preferenceError }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("financial_accounts").select("id,name,currency").eq("workspace_id", workspaceId).order("name"),
    supabase.from("financial_categories").select("id,name,category_type").eq("workspace_id", workspaceId).order("name"),
    supabase.from("workspaces").select("timezone").eq("id", workspaceId).maybeSingle(),
    supabase.from("user_preferences").select("timezone").maybeSingle(),
  ]);
  const timezone = preferences?.timezone ?? workspace?.timezone ?? "Africa/Lagos";
  const today = localDateInTimezone(timezone);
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
  const errors = Boolean(profileError || accountError || categoryError || workspaceError || preferenceError || transactionResult.error || reversalError || savingsError);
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
    reverse: "The transaction could not be reversed. Linked debt and savings transactions need to be corrected in their own records.",
  };

  return <main className="min-h-screen bg-[var(--background)] px-5 py-7 sm:px-10 lg:px-14"><div className="mx-auto max-w-6xl">
    <WorkspaceHeader displayName={profile?.display_name}/>
    {errors && <DataLoadNotice className="mt-5"/>}
    {params.reversed && <p role="status" className="mt-5 rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[14px] text-[#426743]">A reversing ledger transaction was recorded. The original remains in your history.</p>}
    {params.error && <p role="alert" className="mt-5 rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[14px] text-[#8a382e]">{errorMessages[params.error] ?? errorMessages.reverse}</p>}
    <section className="mt-9 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[12px] font-semibold uppercase tracking-[.19em] text-[#8b7137]">Your financial history</p><h1 className="mt-2 font-serif text-[34px] font-normal tracking-[-.04em] text-[var(--forest)] sm:text-[40px]">Transactions</h1><p className="mt-2 text-[15px] text-[var(--muted)]">Corrections are recorded as reversals so the original ledger stays intact.</p></div><Link href="/finance" className="rounded-lg border border-[var(--line)] bg-[var(--paper)] px-4 py-2.5 text-[13px] font-medium text-[var(--forest)]">Finance overview</Link></section>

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
    {!transactionResult.error && totalPages > 1 && <nav aria-label="Transaction pages" className="mt-5 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3"><span className="text-[13px] text-[var(--muted)]">Page {page} of {totalPages} · {count} records</span><div className="flex gap-2">{page > 1 && <Link href={pageHref(page - 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]"><ChevronLeft size={14}/> Previous</Link>}{page < totalPages && <Link href={pageHref(page + 1)} className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] text-[var(--forest)]">Next <ChevronRight size={14}/></Link>}</div></nav>}
    <footer className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] text-[var(--muted)]">Growing intentionally. Living purposefully.</footer>
  </div></main>;
}
