"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/workspace-context";
import { parseMinorUnits } from "@/lib/finance/money";

export async function createFinancialAccountAction(formData: FormData) {
  const parsed = z.object({
    name: z.string().trim().min(2).max(80),
    accountType: z.enum(["cash", "bank", "mobile_wallet", "savings", "other"]),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    openingBalance: z.string().trim().min(1).max(30),
    institutionName: z.string().trim().max(100).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/transactions?error=account-details");

  const currency = parsed.data.currency.toUpperCase();
  let openingBalanceMinor: number | null;
  try {
    openingBalanceMinor = parseMinorUnits(parsed.data.openingBalance, currency, true);
  } catch {
    openingBalanceMinor = null;
  }
  if (openingBalanceMinor === null) redirect("/finance/transactions?error=account-amount");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("financial_accounts").insert({
    workspace_id: workspaceId,
    name: parsed.data.name,
    account_type: parsed.data.accountType,
    currency,
    opening_balance_minor: openingBalanceMinor,
    institution_name: parsed.data.institutionName || null,
  });
  if (error) redirect("/finance/transactions?error=account-save");
  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/savings");
  revalidatePath("/dashboard");
  redirect("/finance/transactions?account-created=1");
}

export async function removeFinancialAccountAction(formData: FormData) {
  const parsed = z.object({ accountId: z.uuid(), confirm: z.literal("yes") }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/transactions?error=account-remove-confirm");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: result, error } = await supabase.rpc("remove_financial_account", {
    target_workspace: workspaceId,
    target_account: parsed.data.accountId,
  });
  if (error) {
    console.error("[finance] remove_financial_account failed", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    redirect("/finance/transactions?error=account-remove");
  }
  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/savings");
  revalidatePath("/dashboard");
  redirect(`/finance/transactions?account-removed=${result === "deleted" ? "deleted" : "archived"}`);
}

export async function createBudgetAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    name: z.string().trim().min(2).max(100),
    categoryId: z.uuid(),
    amount: z.string().trim().min(1).max(30),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    period: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly", "custom"]),
    startsOn: z.iso.date(),
    endsOn: z.union([z.iso.date(), z.literal("")]).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/budgets?error=budget-details");

  const currency = parsed.data.currency.toUpperCase();
  let amountMinor: number | null;
  try { amountMinor = parseMinorUnits(parsed.data.amount, currency); } catch { amountMinor = null; }
  if (amountMinor === null) redirect("/finance/budgets?error=budget-amount");
  if (parsed.data.period === "custom" && !parsed.data.endsOn) redirect("/finance/budgets?error=budget-dates");
  if (parsed.data.endsOn && parsed.data.endsOn < parsed.data.startsOn) redirect("/finance/budgets?error=budget-dates");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.rpc("create_budget", {
    target_workspace: workspaceId,
    request_key: parsed.data.requestKey,
    target_name: parsed.data.name,
    target_category: parsed.data.categoryId,
    target_amount_minor: amountMinor,
    target_currency: currency,
    target_period: parsed.data.period,
    target_starts_on: parsed.data.startsOn,
    target_ends_on: parsed.data.endsOn || null,
  });
  if (error) redirect("/finance/budgets?error=budget-save");
  revalidatePath("/finance");
  revalidatePath("/finance/budgets");
  redirect("/finance/budgets?created=1");
}

export async function createSavingsGoalAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    targetAmount: z.string().trim().min(1).max(30),
    targetAccount: z.uuid(),
    deadline: z.iso.date(),
    contributionFrequency: z.enum(["weekly", "monthly"]).default("monthly"),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/savings?error=savings-details");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: targetAccount } = await supabase.from("financial_accounts").select("currency")
    .eq("id", parsed.data.targetAccount).eq("workspace_id", workspaceId).eq("is_active", true).eq("account_type", "savings").maybeSingle();
  if (!targetAccount) redirect("/finance?error=savings-save");
  const currency = targetAccount.currency.trim();
  let targetAmountMinor: number | null;
  try { targetAmountMinor = parseMinorUnits(parsed.data.targetAmount, currency); } catch { targetAmountMinor = null; }
  if (targetAmountMinor === null) redirect("/finance?error=savings-amount");

  const { error } = await supabase.rpc("create_savings_plan_v3", {
    target_workspace: workspaceId,
    request_token: parsed.data.requestKey,
    target_title: parsed.data.title,
    target_description: parsed.data.description,
    target_amount_minor: targetAmountMinor,
    target_account: parsed.data.targetAccount,
    target_deadline: parsed.data.deadline,
    target_frequency: parsed.data.contributionFrequency,
  });
  if (error) {
    console.error("[finance] create_savings_plan_v3 failed", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    if (error.code === "PGRST202" || error.code === "42883") redirect("/finance/savings?error=savings-migration");
    if (error.code === "42501") redirect("/finance/savings?error=savings-permission");
    redirect(`/finance/savings?error=savings-save&code=${encodeURIComponent(error.code || "unknown")}`);
  }
  revalidatePath("/finance");
  revalidatePath("/finance/savings");
  redirect("/finance/savings?created=1");
}

export async function recordSavingsContributionAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    goalId: z.uuid(),
    sourceAccount: z.uuid(),
    amount: z.string().trim().min(1).max(30),
    contributedOn: z.iso.date(),
    note: z.string().trim().max(500).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/savings?error=contribution-details");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const [{ data: goal }, { data: source }] = await Promise.all([
    supabase.from("savings_goals").select("currency,target_account_id").eq("id", parsed.data.goalId).eq("workspace_id", workspaceId).eq("is_active", true).maybeSingle(),
    supabase.from("financial_accounts").select("id").eq("id", parsed.data.sourceAccount).eq("workspace_id", workspaceId).eq("is_active", true).maybeSingle(),
  ]);
  if (!goal || !source || goal.target_account_id === source.id) redirect("/finance/savings?error=contribution-account");

  let amountMinor: number | null;
  try { amountMinor = parseMinorUnits(parsed.data.amount, goal.currency.trim()); } catch { amountMinor = null; }
  if (amountMinor === null) redirect("/finance/savings?error=contribution-amount");

  const { error } = await supabase.rpc("record_savings_contribution_v2", {
    target_workspace: workspaceId,
    request_token: parsed.data.requestKey,
    target_goal: parsed.data.goalId,
    source_account: parsed.data.sourceAccount,
    target_amount_minor: amountMinor,
    target_contributed_on: parsed.data.contributedOn,
    target_note: parsed.data.note,
  });
  if (error) {
    console.error("[finance] record_savings_contribution_v2 failed", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    redirect(`/finance/savings?error=contribution-save&code=${encodeURIComponent(error.code || "unknown")}`);
  }
  revalidatePath("/finance");
  revalidatePath("/finance/savings");
  revalidatePath("/dashboard");
  redirect("/finance/savings?contributed=1");
}

export async function createFinancialCategoryAction(formData: FormData) {
  const parsed = z.object({
    name: z.string().trim().min(2).max(60),
    categoryType: z.enum(["income", "expense"]),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#53785f"),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/transactions?error=category-details");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.from("financial_categories").insert({
    workspace_id: workspaceId,
    category_type: parsed.data.categoryType,
    name: parsed.data.name,
    color: parsed.data.color,
    icon: "circle",
    display_order: 999,
    is_default: false,
    is_active: true,
  });
  if (error) redirect("/finance/transactions?error=category-save");
  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/budgets");
  redirect("/finance/transactions?category-created=1");
}

export async function createDebtAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    name: z.string().trim().min(2).max(120),
    counterparty: z.string().trim().max(120).default(""),
    direction: z.enum(["payable", "receivable"]),
    originalAmount: z.string().trim().min(1).max(30),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    annualInterestRate: z.coerce.number().min(0).max(100),
    startsOn: z.iso.date(),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
    notes: z.string().trim().max(2000).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance?error=debt-details");

  const currency = parsed.data.currency.toUpperCase();
  let originalAmountMinor: number | null;
  try { originalAmountMinor = parseMinorUnits(parsed.data.originalAmount, currency); } catch { originalAmountMinor = null; }
  if (originalAmountMinor === null) redirect("/finance?error=debt-amount");
  if (parsed.data.dueOn && parsed.data.dueOn < parsed.data.startsOn) redirect("/finance?error=debt-dates");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.rpc("create_debt", {
    target_workspace: workspaceId,
    request_key: parsed.data.requestKey,
    target_name: parsed.data.name,
    target_counterparty: parsed.data.counterparty,
    target_direction: parsed.data.direction,
    target_amount_minor: originalAmountMinor,
    target_currency: currency,
    target_interest_rate: parsed.data.annualInterestRate,
    target_starts_on: parsed.data.startsOn,
    target_due_on: parsed.data.dueOn || null,
    target_notes: parsed.data.notes,
  });
  if (error) redirect("/finance?error=debt-save");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  redirect("/finance?debt-created=1");
}

export async function recordDebtPaymentAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    debtId: z.uuid(),
    sourceAccount: z.uuid(),
    principalAmount: z.string().trim().min(1).max(30),
    interestAmount: z.string().trim().min(1).max(30),
    interestCategory: z.union([z.uuid(), z.literal("")]).default(""),
    paidOn: z.iso.date(),
    note: z.string().trim().max(500).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance?error=debt-payment-details");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: debt } = await supabase.from("debts").select("currency,direction")
    .eq("id", parsed.data.debtId).eq("workspace_id", workspaceId).eq("is_active", true).maybeSingle();
  if (!debt) redirect("/finance?error=debt-select");

  let principalMinor: number | null;
  let interestMinor: number | null;
  try {
    principalMinor = parseMinorUnits(parsed.data.principalAmount, debt.currency.trim(), true);
    interestMinor = parseMinorUnits(parsed.data.interestAmount, debt.currency.trim(), true);
  } catch {
    principalMinor = null;
    interestMinor = null;
  }
  if (principalMinor === null || interestMinor === null || principalMinor + interestMinor === 0) {
    redirect("/finance?error=debt-payment-amount");
  }
  if (interestMinor > 0 && !parsed.data.interestCategory) redirect("/finance?error=debt-interest-category");

  const { error } = await supabase.rpc("record_debt_payment", {
    target_workspace: workspaceId,
    request_key: parsed.data.requestKey,
    target_debt: parsed.data.debtId,
    source_account: parsed.data.sourceAccount,
    target_principal_minor: principalMinor,
    target_interest_minor: interestMinor,
    target_interest_category: interestMinor > 0 ? parsed.data.interestCategory : null,
    target_paid_on: parsed.data.paidOn,
    target_note: parsed.data.note,
  });
  if (error) redirect("/finance?error=debt-payment-save");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  redirect("/finance?debt-payment-recorded=1");
}

export async function recordFinancialTransactionAction(formData: FormData) {
  const parsed = z.object({
    requestKey: z.uuid(),
    transactionType: z.enum(["income", "expense", "transfer"]),
    sourceAccountId: z.uuid(),
    destinationAccountId: z.union([z.uuid(), z.literal("")]).default(""),
    categoryId: z.union([z.uuid(), z.literal("")]).default(""),
    amount: z.string().trim().min(1).max(30),
    occurredOn: z.iso.date(),
    description: z.string().trim().min(2).max(160),
    notes: z.string().trim().max(2000).default(""),
    reference: z.string().trim().max(120).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/transactions?error=transaction-details");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { data: sourceAccount } = await supabase.from("financial_accounts")
    .select("id,currency").eq("id", parsed.data.sourceAccountId).eq("workspace_id", workspaceId).eq("is_active", true).maybeSingle();
  if (!sourceAccount) redirect("/finance/transactions?error=account-select");

  let amountMinor: number | null;
  try {
    amountMinor = parseMinorUnits(parsed.data.amount, sourceAccount.currency.trim(), false);
  } catch {
    amountMinor = null;
  }
  if (amountMinor === null) redirect("/finance/transactions?error=transaction-amount");

  const transactionType = parsed.data.transactionType;
  const destinationAccountId = transactionType === "transfer" ? parsed.data.destinationAccountId || null : null;
  const categoryId = transactionType === "transfer" ? null : parsed.data.categoryId || null;
  if (transactionType === "transfer" && !destinationAccountId) redirect("/finance/transactions?error=destination");
  if (transactionType !== "transfer" && !categoryId) redirect("/finance/transactions?error=category");

  const { error } = await supabase.rpc("save_financial_transaction_v3", {
    target_workspace: workspaceId,
    request_token: parsed.data.requestKey,
    target_type: transactionType,
    source_account: parsed.data.sourceAccountId,
    target_amount_minor: amountMinor,
    target_category: categoryId,
    target_destination: destinationAccountId,
    target_occurred_on: parsed.data.occurredOn,
    target_description: parsed.data.description,
    target_notes: parsed.data.notes,
    target_reference: parsed.data.reference,
  });
  if (error) {
    console.error("[finance] save_financial_transaction_v3 failed", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    if (error.code === "PGRST202" || error.code === "42883") {
      redirect("/finance/transactions?error=finance-migration");
    }
    if (error.code === "42501") redirect("/finance/transactions?error=finance-permission");
    if (error.message.toLowerCase().includes("category")) redirect("/finance/transactions?error=finance-category");
    if (error.message.toLowerCase().includes("account")) redirect("/finance/transactions?error=finance-account");
    if (error.message.toLowerCase().includes("amount")) redirect("/finance/transactions?error=finance-amount");
    redirect(`/finance/transactions?error=transaction-save&code=${encodeURIComponent(error.code || "unknown")}`);
  }

  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/budgets");
  revalidatePath("/finance/savings");
  revalidatePath("/dashboard");
  redirect("/finance/transactions?recorded=1");
}

export async function reverseFinancialTransactionAction(formData: FormData) {
  const parsed = z.object({
    transactionId: z.uuid(),
    requestKey: z.uuid(),
    occurredOn: z.iso.date(),
    notes: z.string().trim().max(2000).default(""),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/finance/transactions?error=invalid");

  const { supabase, workspaceId } = await requireWorkspaceContext();
  const { error } = await supabase.rpc("reverse_financial_transaction", {
    target_workspace: workspaceId,
    target_transaction: parsed.data.transactionId,
    target_request_key: parsed.data.requestKey,
    target_occurred_on: parsed.data.occurredOn,
    target_notes: parsed.data.notes,
  });
  if (error) redirect("/finance/transactions?error=reverse");
  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/reports");
  revalidatePath("/dashboard");
  redirect("/finance/transactions?reversed=1");
}
