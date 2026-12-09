-- Month-level allocation progress based on signed categorized ledger entries.
-- Uses the shared category report so reversals and debt interest are handled consistently.
create function public.financial_budget_progress(
  target_workspace uuid,
  target_start date,
  target_end date,
  target_currency char(3)
)
returns table(
  budget_id uuid,
  budget_name text,
  category_id uuid,
  category_name text,
  category_color text,
  allocated_minor bigint,
  spent_minor numeric,
  currency char(3)
)
language sql stable security definer set search_path = '' as $$
  with spent as (
    select report.category_id, report.category_name, report.color, report.amount_minor
    from public.financial_spending_by_category(target_workspace,target_start,target_end,target_currency) report
    where report.category_type = 'expense'
  ), ranked_budgets as (
    select b.*, row_number() over(partition by b.category_id order by b.starts_on desc,b.created_at desc) as category_rank
    from public.budgets b
    where b.workspace_id=target_workspace and b.currency=upper(target_currency)
      and b.period='monthly' and b.is_active
      and b.starts_on <= target_end and (b.ends_on is null or b.ends_on >= target_start)
      and public.is_workspace_member(target_workspace)
  )
  select b.id,b.name,b.category_id,c.name,c.color,b.amount_minor,
    coalesce(s.amount_minor,0),b.currency
  from ranked_budgets b
  join public.financial_categories c on c.id=b.category_id and c.workspace_id=b.workspace_id
  left join spent s on s.category_id=b.category_id
  where b.category_rank=1
  order by c.display_order,c.name,b.created_at;
$$;
revoke all on function public.financial_budget_progress(uuid,date,date,char) from public,anon,authenticated;
grant execute on function public.financial_budget_progress(uuid,date,date,char) to authenticated;
