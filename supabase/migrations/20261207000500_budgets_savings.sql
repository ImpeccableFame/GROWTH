-- Finance planning: budgets use categorized spending; savings contributions are ledger transfers.
create type public.budget_period as enum ('daily','weekly','monthly','quarterly','yearly','custom');

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_key uuid not null,
  name text not null check(length(btrim(name)) between 2 and 100),
  category_id uuid not null,
  amount_minor bigint not null check(amount_minor between 1 and 9007199254740991),
  currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
  period public.budget_period not null,
  starts_on date not null,
  ends_on date,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,request_key),
  unique(id,workspace_id),
  foreign key(category_id,workspace_id) references public.financial_categories(id,workspace_id) on delete restrict,
  check(ends_on is null or ends_on >= starts_on),
  check(period <> 'custom' or ends_on is not null)
);
create index budgets_workspace_active_idx on public.budgets(workspace_id,is_active,starts_on);
create index budgets_category_idx on public.budgets(workspace_id,category_id,currency);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_key uuid not null,
  title text not null check(length(btrim(title)) between 2 and 120),
  description text not null default '' check(length(description) <= 2000),
  target_amount_minor bigint not null check(target_amount_minor between 1 and 9007199254740991),
  currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
  target_account_id uuid not null,
  deadline date,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,request_key),
  unique(target_account_id),
  unique(id,workspace_id),
  foreign key(target_account_id,workspace_id) references public.financial_accounts(id,workspace_id) on delete restrict
);
create index savings_goals_workspace_active_idx on public.savings_goals(workspace_id,is_active,deadline);

create table public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  goal_id uuid not null,
  transaction_id uuid not null unique,
  amount_minor bigint not null check(amount_minor between 1 and 9007199254740991),
  contributed_on date not null,
  note text not null default '' check(length(note) <= 500),
  created_at timestamptz not null default now(),
  foreign key(goal_id,workspace_id) references public.savings_goals(id,workspace_id) on delete restrict,
  foreign key(transaction_id,workspace_id) references public.financial_transactions(id,workspace_id) on delete restrict
);
create index savings_contributions_goal_date_idx on public.savings_contributions(workspace_id,goal_id,contributed_on desc);

alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.savings_contributions enable row level security;

create policy "Members can view budgets" on public.budgets
  for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can view savings goals" on public.savings_goals
  for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can view savings contributions" on public.savings_contributions
  for select to authenticated using(public.is_workspace_member(workspace_id));

grant select on public.budgets,public.savings_goals,public.savings_contributions to authenticated;

create trigger budgets_updated_at before update on public.budgets
  for each row execute function public.set_updated_at();
create trigger savings_goals_updated_at before update on public.savings_goals
  for each row execute function public.set_updated_at();

create function public.create_budget(
  target_workspace uuid,
  request_key uuid,
  target_name text,
  target_category uuid,
  target_amount_minor bigint,
  target_currency char(3),
  target_period public.budget_period,
  target_starts_on date,
  target_ends_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  new_budget_id uuid;
  existing_budget_id uuid;
  category_type public.financial_category_type;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key is null or length(btrim(target_name)) not between 2 and 100
    or target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991
    or target_starts_on is null or (target_ends_on is not null and target_ends_on < target_starts_on)
    or (target_period = 'custom' and target_ends_on is null) then
    raise exception 'Check the budget details';
  end if;

  select b.id into existing_budget_id from public.budgets b
    where b.workspace_id = target_workspace and b.request_key = request_key;
  if existing_budget_id is not null then return existing_budget_id; end if;

  select c.category_type into category_type from public.financial_categories c
    where c.id = target_category and c.workspace_id = target_workspace and c.is_active;
  if category_type is distinct from 'expense'::public.financial_category_type then
    raise exception 'Choose an active expense category';
  end if;

  insert into public.budgets(workspace_id,request_key,name,category_id,amount_minor,currency,period,starts_on,ends_on,created_by)
    values(target_workspace,request_key,btrim(target_name),target_category,target_amount_minor,upper(target_currency),target_period,target_starts_on,target_ends_on,current_user_id)
    on conflict(workspace_id,request_key) do nothing
    returning id into new_budget_id;
  if new_budget_id is null then
    select b.id into new_budget_id from public.budgets b where b.workspace_id = target_workspace and b.request_key = request_key;
  end if;
  return new_budget_id;
end;
$$;
revoke all on function public.create_budget(uuid,uuid,text,uuid,bigint,char,public.budget_period,date,date) from public,anon,authenticated;
grant execute on function public.create_budget(uuid,uuid,text,uuid,bigint,char,public.budget_period,date,date) to authenticated;

create function public.budget_current_progress(target_workspace uuid,target_date date)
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
  )
  select w.id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,
    least(w.window_end,coalesce(w.ends_on + 1,w.window_end)),
    coalesce(sum(t.amount_minor),0)
  from windows w
  left join public.financial_transactions t on t.workspace_id = w.workspace_id
    and t.transaction_type = 'expense' and t.category_id = w.category_id and t.currency = w.currency
    and t.occurred_on >= w.window_start and t.occurred_on < w.window_end
    and (w.ends_on is null or t.occurred_on <= w.ends_on)
  group by w.id,w.name,w.category_id,w.category_name,w.amount_minor,w.currency,w.period,w.window_start,w.window_end,w.ends_on;
$$;
revoke all on function public.budget_current_progress(uuid,date) from public,anon,authenticated;
grant execute on function public.budget_current_progress(uuid,date) to authenticated;

create function public.create_savings_goal(
  target_workspace uuid,
  request_key uuid,
  target_title text,
  target_description text,
  target_amount_minor bigint,
  target_currency char(3),
  target_account uuid,
  target_deadline date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  account_type public.financial_account_type;
  account_currency char(3);
  goal_id uuid;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key is null or length(btrim(target_title)) not between 2 and 120
    or length(coalesce(target_description,'')) > 2000
    or target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991 then
    raise exception 'Check the savings goal details';
  end if;

  select a.account_type,a.currency into account_type,account_currency
    from public.financial_accounts a where a.id = target_account and a.workspace_id = target_workspace and a.is_active;
  if account_type is distinct from 'savings'::public.financial_account_type or account_currency <> upper(target_currency) then
    raise exception 'Choose an active savings account using the goal currency';
  end if;

  insert into public.savings_goals(workspace_id,request_key,title,description,target_amount_minor,currency,target_account_id,deadline,created_by)
    values(target_workspace,request_key,btrim(target_title),coalesce(target_description,''),target_amount_minor,upper(target_currency),target_account,target_deadline,current_user_id)
    on conflict(workspace_id,request_key) do nothing
    returning id into goal_id;
  if goal_id is null then
    select g.id into goal_id from public.savings_goals g where g.workspace_id = target_workspace and g.request_key = request_key;
  end if;
  return goal_id;
end;
$$;
revoke all on function public.create_savings_goal(uuid,uuid,text,text,bigint,char,uuid,date) from public,anon,authenticated;
grant execute on function public.create_savings_goal(uuid,uuid,text,text,bigint,char,uuid,date) to authenticated;

create function public.record_savings_contribution(
  target_workspace uuid,
  request_key uuid,
  target_goal uuid,
  source_account uuid,
  target_amount_minor bigint,
  target_contributed_on date,
  target_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  goal_row record;
  transaction_id uuid;
  existing_transaction_id uuid;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991
    or target_contributed_on is null or length(coalesce(target_note,'')) > 500 then
    raise exception 'Check the savings contribution details';
  end if;

  select g.id,g.title,g.target_account_id into goal_row
    from public.savings_goals g where g.id = target_goal and g.workspace_id = target_workspace and g.is_active;
  if goal_row.id is null then raise exception 'Choose an active savings goal'; end if;

  select t.id into existing_transaction_id from public.financial_transactions t
    where t.workspace_id = target_workspace and t.request_key = request_key;
  if existing_transaction_id is not null then
    if exists(select 1 from public.savings_contributions c where c.transaction_id = existing_transaction_id and c.goal_id = target_goal) then
      return existing_transaction_id;
    end if;
    raise exception 'This request key has already been used';
  end if;

  transaction_id := public.record_financial_transaction(
    target_workspace,request_key,'transfer',source_account,target_amount_minor,null,goal_row.target_account_id,
    target_contributed_on,'Savings contribution: ' || goal_row.title,coalesce(target_note,''),'SAVINGS:' || goal_row.id::text
  );

  insert into public.savings_contributions(workspace_id,goal_id,transaction_id,amount_minor,contributed_on,note)
    values(target_workspace,target_goal,transaction_id,target_amount_minor,target_contributed_on,coalesce(target_note,''))
    on conflict(transaction_id) do nothing;
  return transaction_id;
end;
$$;
revoke all on function public.record_savings_contribution(uuid,uuid,uuid,uuid,bigint,date,text) from public,anon,authenticated;
grant execute on function public.record_savings_contribution(uuid,uuid,uuid,uuid,bigint,date,text) to authenticated;
