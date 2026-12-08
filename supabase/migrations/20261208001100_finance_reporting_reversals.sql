alter table public.financial_transactions add column reversal_of_id uuid;
alter table public.financial_transactions
  add constraint financial_transactions_reversal_fk
  foreign key (reversal_of_id, workspace_id) references public.financial_transactions(id, workspace_id) on delete restrict;
alter table public.financial_transactions
  add constraint financial_transactions_not_self_reversal check (reversal_of_id is null or reversal_of_id <> id);
create unique index financial_transactions_one_reversal_idx
  on public.financial_transactions(workspace_id, reversal_of_id) where reversal_of_id is not null;

create function public.reverse_financial_transaction(
  target_workspace uuid,
  target_transaction uuid,
  target_request_key uuid,
  target_occurred_on date,
  target_notes text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
  original public.financial_transactions%rowtype;
  reversal_id uuid;
  request_transaction uuid;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if target_transaction is null or target_request_key is null or target_occurred_on is null or length(coalesce(target_notes,'')) > 2000 then
    raise exception 'Check the reversal details';
  end if;

  select t.* into original from public.financial_transactions t
    where t.id = target_transaction and t.workspace_id = target_workspace for update;
  if original.id is null then raise exception 'Transaction not found'; end if;
  if original.reversal_of_id is not null then raise exception 'A reversal cannot be reversed'; end if;

  select t.id into reversal_id from public.financial_transactions t
    where t.workspace_id = target_workspace and t.reversal_of_id = target_transaction;
  if reversal_id is not null then return reversal_id; end if;

  if original.debt_id is not null or exists (
    select 1 from public.savings_contributions c where c.workspace_id = target_workspace and c.transaction_id = original.id
  ) then
    raise exception 'Use the linked debt or savings record to correct this transaction';
  end if;

  select t.id into request_transaction from public.financial_transactions t
    where t.workspace_id = target_workspace and t.request_key = target_request_key;
  if request_transaction is not null then raise exception 'This request key has already been used'; end if;

  insert into public.financial_transactions (
    workspace_id, request_key, transaction_type, source_account_id, destination_account_id,
    category_id, currency, amount_minor, occurred_on, description, notes, reference, created_by, reversal_of_id
  ) values (
    target_workspace, target_request_key, original.transaction_type,
    case when original.transaction_type = 'transfer' then original.destination_account_id else original.source_account_id end,
    case when original.transaction_type = 'transfer' then original.source_account_id else original.destination_account_id end,
    original.category_id, original.currency, original.amount_minor, target_occurred_on,
    left('Reversal: ' || original.description, 160), coalesce(target_notes,''), original.id::text, current_user_id, original.id
  ) on conflict (workspace_id, reversal_of_id) where reversal_of_id is not null do nothing
  returning id into reversal_id;

  if reversal_id is null then
    select t.id into reversal_id from public.financial_transactions t
      where t.workspace_id = target_workspace and t.reversal_of_id = target_transaction;
    return reversal_id;
  end if;

  insert into public.transaction_entries(workspace_id, transaction_id, account_id, category_id, debt_id, amount_minor)
    select e.workspace_id, reversal_id, e.account_id, e.category_id, e.debt_id, -e.amount_minor
      from public.transaction_entries e where e.workspace_id = target_workspace and e.transaction_id = original.id;
  return reversal_id;
end $$;
revoke all on function public.reverse_financial_transaction(uuid,uuid,uuid,date,text) from public, anon;
grant execute on function public.reverse_financial_transaction(uuid,uuid,uuid,date,text) to authenticated;

create or replace function public.financial_monthly_summary(target_workspace uuid,target_month date,target_currency char(3))
returns table(total_income_minor numeric,total_expense_minor numeric)
language sql stable security definer set search_path = '' as $$
  with normal_flow as (
    select
      coalesce(sum(case when t.transaction_type = 'income' then case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end else 0 end),0) as income_minor,
      coalesce(sum(case when t.transaction_type = 'expense' then case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end else 0 end),0) as expense_minor
    from public.financial_transactions t
    where t.workspace_id = target_workspace and t.currency = target_currency
      and t.debt_id is null
      and t.occurred_on >= date_trunc('month',target_month)::date
      and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date
  ), debt_flow as (
    select
      coalesce(sum(case when c.category_type = 'income' then -e.amount_minor else 0 end
        * case when t.reversal_of_id is null then 1 else -1 end),0) as income_minor,
      coalesce(sum(case when c.category_type = 'expense' then e.amount_minor else 0 end
        * case when t.reversal_of_id is null then 1 else -1 end),0) as expense_minor
    from public.financial_transactions t
    join public.transaction_entries e on e.transaction_id = t.id and e.workspace_id = t.workspace_id
    join public.financial_categories c on c.id = e.category_id and c.workspace_id = e.workspace_id
    where t.workspace_id = target_workspace and t.currency = target_currency and t.debt_id is not null
      and t.occurred_on >= date_trunc('month',target_month)::date
      and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date
  )
  select n.income_minor + d.income_minor, n.expense_minor + d.expense_minor
  from normal_flow n cross join debt_flow d
  where public.is_workspace_member(target_workspace);
$$;
revoke all on function public.financial_monthly_summary(uuid,date,char) from public,anon,authenticated;
grant execute on function public.financial_monthly_summary(uuid,date,char) to authenticated;

create or replace function public.budget_current_progress(target_workspace uuid,target_date date)
returns table(budget_id uuid,name text,category_id uuid,category_name text,amount_minor bigint,currency char(3),period public.budget_period,period_starts_on date,period_ends_on date,spent_minor numeric)
language sql stable security definer set search_path = '' as $$
  with windows as (
    select b.id,b.workspace_id,b.name,b.category_id,c.name as category_name,b.amount_minor,b.currency,b.period,b.starts_on,b.ends_on,
      greatest(b.starts_on,case b.period
        when 'daily' then target_date
        when 'weekly' then date_trunc('week',target_date::timestamp)::date
        when 'monthly' then date_trunc('month',target_date::timestamp)::date
        when 'quarterly' then date_trunc('quarter',target_date::timestamp)::date
        when 'yearly' then date_trunc('year',target_date::timestamp)::date
        else b.starts_on end) as window_start,
      case b.period
        when 'daily' then target_date + 1
        when 'weekly' then date_trunc('week',target_date::timestamp)::date + 7
        when 'monthly' then (date_trunc('month',target_date::timestamp) + interval '1 month')::date
        when 'quarterly' then (date_trunc('quarter',target_date::timestamp) + interval '3 months')::date
        when 'yearly' then (date_trunc('year',target_date::timestamp) + interval '1 year')::date
        else b.ends_on + 1 end as window_end
    from public.budgets b join public.financial_categories c on c.id = b.category_id and c.workspace_id = b.workspace_id
    where b.workspace_id = target_workspace and b.is_active and b.starts_on <= target_date
      and (b.ends_on is null or b.ends_on >= target_date) and public.is_workspace_member(target_workspace)
  ), spending as (
    select t.workspace_id,t.category_id,t.currency,t.occurred_on,
      case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end as expense_minor
    from public.financial_transactions t where t.transaction_type = 'expense' and t.debt_id is null
    union all
    select t.workspace_id,e.category_id,t.currency,t.occurred_on,
      case when t.reversal_of_id is null then e.amount_minor else -e.amount_minor end as amount_minor
    from public.financial_transactions t
    join public.transaction_entries e on e.transaction_id = t.id and e.workspace_id = t.workspace_id
    join public.financial_categories c on c.id = e.category_id and c.workspace_id = e.workspace_id
    where t.debt_id is not null and c.category_type = 'expense'
  )
  select w.id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,
    least(w.window_end,coalesce(w.ends_on + 1,w.window_end)),coalesce(sum(s.expense_minor),0)
  from windows w left join spending s on s.workspace_id = w.workspace_id and s.category_id = w.category_id and s.currency = w.currency
    and s.occurred_on >= w.window_start and s.occurred_on < w.window_end and (w.ends_on is null or s.occurred_on <= w.ends_on)
  group by w.id,w.workspace_id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,w.window_end,w.ends_on;
$$;
revoke all on function public.budget_current_progress(uuid,date) from public,anon,authenticated;
grant execute on function public.budget_current_progress(uuid,date) to authenticated;

create function public.financial_cashflow_by_month(target_workspace uuid,target_year integer,target_currency char(3))
returns table(month_start date,income_minor numeric,expense_minor numeric,net_minor numeric)
language sql stable security definer set search_path = '' as $$
  with months as (
    select generate_series(make_date(target_year,1,1),make_date(target_year,12,1),interval '1 month')::date as month_start
  ), normal_flow as (
    select date_trunc('month',t.occurred_on)::date as month_start,
      sum(case when t.transaction_type='income' then case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end else 0 end) as income_minor,
      sum(case when t.transaction_type='expense' then case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end else 0 end) as expense_minor
    from public.financial_transactions t where t.workspace_id=target_workspace and t.currency=target_currency and t.debt_id is null
      and t.occurred_on >= make_date(target_year,1,1) and t.occurred_on < make_date(target_year+1,1,1)
    group by 1
  ), debt_flow as (
    select date_trunc('month',t.occurred_on)::date as month_start,
      sum(case when c.category_type='income' then -e.amount_minor else 0 end
        * case when t.reversal_of_id is null then 1 else -1 end) as income_minor,
      sum(case when c.category_type='expense' then e.amount_minor else 0 end
        * case when t.reversal_of_id is null then 1 else -1 end) as expense_minor
    from public.financial_transactions t join public.transaction_entries e on e.transaction_id=t.id and e.workspace_id=t.workspace_id
    join public.financial_categories c on c.id=e.category_id and c.workspace_id=e.workspace_id
    where t.workspace_id=target_workspace and t.currency=target_currency and t.debt_id is not null
      and t.occurred_on >= make_date(target_year,1,1) and t.occurred_on < make_date(target_year+1,1,1)
    group by 1
  )
  select m.month_start,coalesce(n.income_minor,0)+coalesce(d.income_minor,0),
    coalesce(n.expense_minor,0)+coalesce(d.expense_minor,0),
    coalesce(n.income_minor,0)+coalesce(d.income_minor,0)-coalesce(n.expense_minor,0)-coalesce(d.expense_minor,0)
  from months m left join normal_flow n using(month_start) left join debt_flow d using(month_start)
  where public.is_workspace_member(target_workspace) order by m.month_start;
$$;
revoke all on function public.financial_cashflow_by_month(uuid,integer,char) from public,anon,authenticated;
grant execute on function public.financial_cashflow_by_month(uuid,integer,char) to authenticated;

create function public.financial_spending_by_category(target_workspace uuid,target_start date,target_end date,target_currency char(3))
returns table(category_id uuid,category_name text,color text,category_type public.financial_category_type,amount_minor numeric)
language sql stable security definer set search_path = '' as $$
  with amounts as (
    select t.category_id,t.currency,t.occurred_on,c.category_type,
      case when c.category_type='income' and t.reversal_of_id is not null then -t.amount_minor
        when c.category_type='income' then t.amount_minor
        when t.reversal_of_id is not null then -t.amount_minor else t.amount_minor end as amount_minor
    from public.financial_transactions t join public.financial_categories c on c.id=t.category_id and c.workspace_id=t.workspace_id
    where t.workspace_id=target_workspace and t.debt_id is null and t.category_id is not null
      and t.currency=target_currency and t.occurred_on between target_start and target_end
    union all
    select e.category_id,t.currency,t.occurred_on,c.category_type,
      (case when c.category_type='income' then -e.amount_minor else e.amount_minor end) * case when t.reversal_of_id is null then 1 else -1 end
    from public.financial_transactions t join public.transaction_entries e on e.transaction_id=t.id and e.workspace_id=t.workspace_id
    join public.financial_categories c on c.id=e.category_id and c.workspace_id=e.workspace_id
    where t.workspace_id=target_workspace and t.debt_id is not null and t.currency=target_currency and t.occurred_on between target_start and target_end
  )
  select a.category_id,c.name,c.color,a.category_type,sum(a.amount_minor)
  from amounts a join public.financial_categories c on c.id=a.category_id and c.workspace_id=target_workspace
  where public.is_workspace_member(target_workspace)
  group by a.category_id,c.name,c.color,a.category_type order by abs(sum(a.amount_minor)) desc;
$$;
revoke all on function public.financial_spending_by_category(uuid,date,date,char) from public,anon,authenticated;
grant execute on function public.financial_spending_by_category(uuid,date,date,char) to authenticated;
