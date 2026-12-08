-- Debt balances and settlements are linked to real ledger account movements.
create type public.debt_direction as enum ('payable','receivable');

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_key uuid not null,
  name text not null check(length(btrim(name)) between 2 and 120),
  counterparty text not null default '' check(length(counterparty) <= 120),
  direction public.debt_direction not null,
  original_amount_minor bigint not null check(original_amount_minor between 1 and 9007199254740991),
  currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
  annual_interest_rate numeric(7,4) not null default 0 check(annual_interest_rate between 0 and 100),
  starts_on date not null,
  due_on date,
  notes text not null default '' check(length(notes) <= 2000),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,request_key),
  unique(id,workspace_id),
  check(due_on is null or due_on >= starts_on)
);
create index debts_workspace_active_idx on public.debts(workspace_id,is_active,due_on);

alter table public.financial_transactions add column debt_id uuid;
alter table public.financial_transactions add column principal_minor bigint;
alter table public.financial_transactions add column interest_minor bigint;
alter table public.financial_transactions add constraint financial_transactions_debt_fk
  foreign key(debt_id,workspace_id) references public.debts(id,workspace_id) on delete restrict;
alter table public.financial_transactions drop constraint financial_transactions_check;
alter table public.financial_transactions add constraint financial_transactions_type_shape_check check (
  (
    transaction_type in ('income','expense') and destination_account_id is null and debt_id is null
    and principal_minor is null and interest_minor is null and category_id is not null
  ) or (
    transaction_type = 'transfer' and debt_id is null and principal_minor is null and interest_minor is null
    and destination_account_id is not null and destination_account_id <> source_account_id and category_id is null
  ) or (
    transaction_type = 'transfer' and debt_id is not null and destination_account_id is null
    and principal_minor is not null and principal_minor >= 0 and interest_minor is not null and interest_minor >= 0
    and principal_minor + interest_minor = amount_minor
    and ((interest_minor = 0 and category_id is null) or (interest_minor > 0 and category_id is not null))
  )
);
create index financial_transactions_debt_idx on public.financial_transactions(workspace_id,debt_id,occurred_on desc) where debt_id is not null;

alter table public.transaction_entries add column debt_id uuid;
alter table public.transaction_entries add constraint transaction_entries_debt_fk
  foreign key(debt_id,workspace_id) references public.debts(id,workspace_id) on delete restrict;
alter table public.transaction_entries drop constraint transaction_entries_check;
alter table public.transaction_entries add constraint transaction_entries_one_target_check
  check(num_nonnulls(account_id,category_id,debt_id) = 1);
create index transaction_entries_debt_idx on public.transaction_entries(workspace_id,debt_id) where debt_id is not null;

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  debt_id uuid not null,
  transaction_id uuid not null unique,
  principal_minor bigint not null check(principal_minor between 0 and 9007199254740991),
  interest_minor bigint not null check(interest_minor between 0 and 9007199254740991),
  paid_on date not null,
  note text not null default '' check(length(note) <= 500),
  created_at timestamptz not null default now(),
  foreign key(debt_id,workspace_id) references public.debts(id,workspace_id) on delete restrict,
  foreign key(transaction_id,workspace_id) references public.financial_transactions(id,workspace_id) on delete restrict,
  check(principal_minor + interest_minor > 0)
);
create index debt_payments_debt_date_idx on public.debt_payments(workspace_id,debt_id,paid_on desc);

alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
create policy "Members can view debts" on public.debts for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can view debt payments" on public.debt_payments for select to authenticated using(public.is_workspace_member(workspace_id));
grant select on public.debts,public.debt_payments to authenticated;
create trigger debts_updated_at before update on public.debts
  for each row execute function public.set_updated_at();

create view public.debt_balances with (security_invoker = true) as
  select d.id as debt_id,d.workspace_id,d.name,d.counterparty,d.direction,d.original_amount_minor,d.currency,
    d.annual_interest_rate,d.starts_on,d.due_on,d.is_active,
    d.original_amount_minor - coalesce(sum(p.principal_minor),0) as outstanding_minor
  from public.debts d
  left join public.debt_payments p on p.debt_id = d.id and p.workspace_id = d.workspace_id
  group by d.id;
grant select on public.debt_balances to authenticated;

create function public.create_debt(
  target_workspace uuid,
  request_key uuid,
  target_name text,
  target_counterparty text,
  target_direction public.debt_direction,
  target_amount_minor bigint,
  target_currency char(3),
  target_interest_rate numeric,
  target_starts_on date,
  target_due_on date,
  target_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  debt_id uuid;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key is null or length(btrim(target_name)) not between 2 and 120
    or length(coalesce(target_counterparty,'')) > 120 or length(coalesce(target_notes,'')) > 2000
    or target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991
    or target_interest_rate is null or target_interest_rate not between 0 and 100
    or target_starts_on is null or (target_due_on is not null and target_due_on < target_starts_on) then
    raise exception 'Check the debt details';
  end if;

  insert into public.debts(workspace_id,request_key,name,counterparty,direction,original_amount_minor,currency,annual_interest_rate,starts_on,due_on,notes,created_by)
    values(target_workspace,request_key,btrim(target_name),coalesce(btrim(target_counterparty),''),target_direction,target_amount_minor,upper(target_currency),target_interest_rate,target_starts_on,target_due_on,coalesce(target_notes,''),current_user_id)
    on conflict(workspace_id,request_key) do nothing
    returning id into debt_id;
  if debt_id is null then
    select d.id into debt_id from public.debts d where d.workspace_id = target_workspace and d.request_key = request_key;
  end if;
  return debt_id;
end;
$$;
revoke all on function public.create_debt(uuid,uuid,text,text,public.debt_direction,bigint,char,numeric,date,date,text) from public,anon,authenticated;
grant execute on function public.create_debt(uuid,uuid,text,text,public.debt_direction,bigint,char,numeric,date,date,text) to authenticated;

create function public.record_debt_payment(
  target_workspace uuid,
  request_key uuid,
  target_debt uuid,
  source_account uuid,
  target_principal_minor bigint,
  target_interest_minor bigint,
  target_interest_category uuid,
  target_paid_on date,
  target_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  debt_row record;
  source_currency char(3);
  source_active boolean;
  category_type public.financial_category_type;
  current_outstanding numeric;
  total_amount bigint;
  new_transaction_id uuid;
  existing_transaction_id uuid;
  account_entry bigint;
  debt_entry bigint;
  category_entry bigint;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key is null or target_principal_minor is null or target_principal_minor < 0
    or target_interest_minor is null or target_interest_minor < 0
    or target_principal_minor + target_interest_minor < 1
    or target_principal_minor + target_interest_minor > 9007199254740991
    or target_paid_on is null or length(coalesce(target_note,'')) > 500 then
    raise exception 'Check the debt payment details';
  end if;

  select t.id into existing_transaction_id from public.financial_transactions t
    where t.workspace_id = target_workspace and t.request_key = request_key;
  if existing_transaction_id is not null then
    if exists(select 1 from public.debt_payments p where p.transaction_id = existing_transaction_id and p.debt_id = target_debt) then
      return existing_transaction_id;
    end if;
    raise exception 'This request key has already been used';
  end if;

  select d.id,d.name,d.direction,d.original_amount_minor,d.currency into debt_row
    from public.debts d where d.id = target_debt and d.workspace_id = target_workspace and d.is_active for update;
  if debt_row.id is null then raise exception 'Choose an active debt'; end if;
  select coalesce(sum(p.principal_minor),0) into current_outstanding from public.debt_payments p
    where p.workspace_id = target_workspace and p.debt_id = target_debt;
  current_outstanding := debt_row.original_amount_minor - current_outstanding;
  if target_principal_minor > current_outstanding then raise exception 'Principal exceeds the outstanding balance'; end if;

  select a.currency,a.is_active into source_currency,source_active from public.financial_accounts a
    where a.id = source_account and a.workspace_id = target_workspace for update;
  if source_currency is null or not source_active or source_currency <> debt_row.currency then
    raise exception 'Choose an active account using the debt currency';
  end if;

  if target_interest_minor > 0 then
    select c.category_type into category_type from public.financial_categories c
      where c.id = target_interest_category and c.workspace_id = target_workspace and c.is_active;
    if debt_row.direction = 'payable' and category_type is distinct from 'expense'::public.financial_category_type then
      raise exception 'Choose an expense category for interest paid';
    elsif debt_row.direction = 'receivable' and category_type is distinct from 'income'::public.financial_category_type then
      raise exception 'Choose an income category for interest received';
    end if;
  elsif target_interest_category is not null then
    raise exception 'An interest category is only used when interest is recorded';
  end if;

  total_amount := target_principal_minor + target_interest_minor;
  account_entry := case when debt_row.direction = 'payable' then -total_amount else total_amount end;
  debt_entry := case when debt_row.direction = 'payable' then target_principal_minor else -target_principal_minor end;
  category_entry := case when debt_row.direction = 'payable' then target_interest_minor else -target_interest_minor end;

  insert into public.financial_transactions(
    workspace_id,request_key,transaction_type,source_account_id,category_id,debt_id,currency,
    amount_minor,principal_minor,interest_minor,occurred_on,description,notes,reference,created_by
  ) values (
    target_workspace,request_key,'transfer',source_account,target_interest_category,target_debt,debt_row.currency,
    total_amount,target_principal_minor,target_interest_minor,target_paid_on,
    case when debt_row.direction = 'payable' then 'Repayment: ' else 'Collection: ' end || debt_row.name,
    coalesce(target_note,''),'DEBT:' || debt_row.id::text,current_user_id
  ) returning id into new_transaction_id;

  insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
    values(target_workspace,new_transaction_id,source_account,account_entry);
  if target_principal_minor > 0 then
    insert into public.transaction_entries(workspace_id,transaction_id,debt_id,amount_minor)
      values(target_workspace,new_transaction_id,target_debt,debt_entry);
  end if;
  if target_interest_minor > 0 then
    insert into public.transaction_entries(workspace_id,transaction_id,category_id,amount_minor)
      values(target_workspace,new_transaction_id,target_interest_category,category_entry);
  end if;

  insert into public.debt_payments(workspace_id,debt_id,transaction_id,principal_minor,interest_minor,paid_on,note)
    values(target_workspace,target_debt,new_transaction_id,target_principal_minor,target_interest_minor,target_paid_on,coalesce(target_note,''));
  return new_transaction_id;
end;
$$;
revoke all on function public.record_debt_payment(uuid,uuid,uuid,uuid,bigint,bigint,uuid,date,text) from public,anon,authenticated;
grant execute on function public.record_debt_payment(uuid,uuid,uuid,uuid,bigint,bigint,uuid,date,text) to authenticated;

create or replace function public.financial_monthly_summary(target_workspace uuid,target_month date,target_currency char(3))
returns table(total_income_minor numeric,total_expense_minor numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select sum(t.amount_minor) from public.financial_transactions t
      where t.workspace_id = target_workspace and t.currency = target_currency and t.transaction_type = 'income'
        and t.occurred_on >= date_trunc('month',target_month)::date
        and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date),0)
    + coalesce((select sum(-e.amount_minor) from public.financial_transactions t
      join public.transaction_entries e on e.transaction_id = t.id and e.workspace_id = t.workspace_id
      join public.financial_categories c on c.id = e.category_id and c.workspace_id = e.workspace_id
      where t.workspace_id = target_workspace and t.currency = target_currency and t.debt_id is not null
        and c.category_type = 'income' and e.amount_minor < 0
        and t.occurred_on >= date_trunc('month',target_month)::date
        and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date),0),
    coalesce((select sum(t.amount_minor) from public.financial_transactions t
      where t.workspace_id = target_workspace and t.currency = target_currency and t.transaction_type = 'expense'
        and t.occurred_on >= date_trunc('month',target_month)::date
        and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date),0)
    + coalesce((select sum(e.amount_minor) from public.financial_transactions t
      join public.transaction_entries e on e.transaction_id = t.id and e.workspace_id = t.workspace_id
      join public.financial_categories c on c.id = e.category_id and c.workspace_id = e.workspace_id
      where t.workspace_id = target_workspace and t.currency = target_currency and t.debt_id is not null
        and c.category_type = 'expense' and e.amount_minor > 0
        and t.occurred_on >= date_trunc('month',target_month)::date
        and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date),0)
  where public.is_workspace_member(target_workspace);
$$;

create or replace function public.budget_current_progress(target_workspace uuid,target_date date)
returns table(
  budget_id uuid,
  name text,
  category_id uuid,
  category_name text,
  amount_minor bigint,
  currency char(3),
  period public.budget_period,
  period_starts_on date,
  period_ends_on date,
  spent_minor numeric
)
language sql
stable
security definer
set search_path = ''
as $$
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
    from public.budgets b
    join public.financial_categories c on c.id = b.category_id and c.workspace_id = b.workspace_id
    where b.workspace_id = target_workspace and b.is_active and b.starts_on <= target_date
      and (b.ends_on is null or b.ends_on >= target_date)
      and public.is_workspace_member(target_workspace)
  ), spending as (
    select t.workspace_id,t.category_id,t.currency,t.occurred_on,t.amount_minor as expense_minor
      from public.financial_transactions t where t.transaction_type = 'expense'
    union all
    select t.workspace_id,e.category_id,t.currency,t.occurred_on,e.amount_minor
      from public.financial_transactions t
      join public.transaction_entries e on e.transaction_id = t.id and e.workspace_id = t.workspace_id
      join public.financial_categories c on c.id = e.category_id and c.workspace_id = e.workspace_id
      where t.debt_id is not null and c.category_type = 'expense' and e.amount_minor > 0
  )
  select w.id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,
    least(w.window_end,coalesce(w.ends_on + 1,w.window_end)),coalesce(sum(s.expense_minor),0)
  from windows w
  left join spending s on s.workspace_id = w.workspace_id and s.category_id = w.category_id and s.currency = w.currency
    and s.occurred_on >= w.window_start and s.occurred_on < w.window_end
    and (w.ends_on is null or s.occurred_on <= w.ends_on)
  group by w.id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,w.window_end,w.ends_on;
$$;
