import { NextResponse } from "next/server";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";

export async function GET() {
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const workspaceTables = ["annual_plans", "pillars", "goals", "milestones", "tasks", "habits", "habit_logs", "financial_accounts", "financial_categories", "financial_transactions", "transaction_entries", "budgets", "savings_goals", "savings_contributions", "debts", "debt_payments", "achievements", "calendar_events"] as const;
  const results = await Promise.all(workspaceTables.map((table) => supabase.from(table).select("*").eq("workspace_id", workspaceId)));
  if (results.some((result) => result.error)) return NextResponse.json({ error: "Could not export all workspace data. Please try again." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  const [{ data: profile, error: profileError }, { data: preferences, error: preferencesError }, { data: journal, error: journalError }, { data: reviews, error: reviewsError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("profiles").select("id,display_name,created_at,updated_at").eq("id", userId).maybeSingle(),
    supabase.from("user_preferences").select("theme,currency,timezone,annual_plan_start_month,notifications,created_at,updated_at").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("journal_entries").select("*").eq("workspace_id", workspaceId).eq("owner_id", userId),
    supabase.from("reviews").select("*").eq("workspace_id", workspaceId).eq("owner_id", userId),
    supabase.from("workspaces").select("id,name,default_currency,timezone,created_at,updated_at").eq("id", workspaceId).maybeSingle(),
  ]);
  if (profileError || preferencesError || journalError || reviewsError || workspaceError) return NextResponse.json({ error: "Could not export all account data. Please try again." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  const reviewIds = (reviews ?? []).map((review) => review.id);
  const { data: reviewMetrics, error: metricsError } = reviewIds.length
    ? await supabase.from("review_metrics").select("*").eq("workspace_id", workspaceId).in("review_id", reviewIds)
    : { data: [], error: null };
  if (metricsError) return NextResponse.json({ error: "Could not export review metrics. Please try again." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  const data: Record<string, unknown> = Object.fromEntries(workspaceTables.map((table, index) => [table, results[index].data]));
  data.profile = profile;
  data.preferences = preferences;
  data.journal_entries = journal;
  data.reviews = reviews;
  data.review_metrics = reviewMetrics;
  data.workspace = workspace;
  const filename = `growth-data-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify({ exported_at: new Date().toISOString(), data }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
