-- Phase 3 foundation: workspace-scoped accounts and an immutable, balanced ledger.
create type public.financial_account_type as enum ('cash','bank','mobile_wallet','savings','other');
create type public.financial_transaction_type as enum ('income','expense','transfer');

alter table public.financial_categories add constraint financial_categories_id_workspace_key unique(id,workspace_id);

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check(length(btrim(name)) between 2 and 80),
  account_type public.financial_account_type not null,
  currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0 check(opening_balance_minor between 0 and 9007199254740991),
  institution_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id,workspace_id)
);
create index financial_accounts_workspace_active_idx on public.financial_accounts(workspace_id,is_active,created_at);

create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_key uuid not null,
  transaction_type public.financial_transaction_type not null,
  source_account_id uuid not null,
  destination_account_id uuid,
  category_id uuid,
  currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check(amount_minor between 1 and 9007199254740991),
  occurred_on date not null,
  description text not null check(length(btrim(description)) between 2 and 160),
  notes text not null default '' check(length(notes) <= 2000),
  reference text not null default '' check(length(reference) <= 120),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(workspace_id,request_key),
  unique(id,workspace_id),
  foreign key(source_account_id,workspace_id) references public.financial_accounts(id,workspace_id) on delete restrict,
  foreign key(destination_account_id,workspace_id) references public.financial_accounts(id,workspace_id) on delete restrict,
  foreign key(category_id,workspace_id) references public.financial_categories(id,workspace_id) on delete restrict,
  check (
    (transaction_type in ('income','expense') and destination_account_id is null and category_id is not null)
    or
    (transaction_type = 'transfer' and destination_account_id is not null and destination_account_id <> source_account_id and category_id is null)
  )
);
create index financial_transactions_workspace_date_idx on public.financial_transactions(workspace_id,occurred_on desc,created_at desc);
create index financial_transactions_workspace_type_date_idx on public.financial_transactions(workspace_id,transaction_type,occurred_on desc);

create table public.transaction_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  account_id uuid,
  category_id uuid,
  amount_minor bigint not null check(amount_minor <> 0),
  created_at timestamptz not null default now(),
  foreign key(transaction_id,workspace_id) references public.financial_transactions(id,workspace_id) on delete restrict,
  foreign key(account_id,workspace_id) references public.financial_accounts(id,workspace_id) on delete restrict,
  foreign key(category_id,workspace_id) references public.financial_categories(id,workspace_id) on delete restrict,
  check ((account_id is null) <> (category_id is null))
);
create index transaction_entries_account_idx on public.transaction_entries(workspace_id,account_id) where account_id is not null;
create index transaction_entries_transaction_idx on public.transaction_entries(transaction_id);

alter table public.financial_accounts enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.transaction_entries enable row level security;

create policy "Members can view financial accounts" on public.financial_accounts
  for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can create financial accounts" on public.financial_accounts
  for insert to authenticated with check(public.is_workspace_member(workspace_id));
create policy "Members can view financial transactions" on public.financial_transactions
  for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can view transaction entries" on public.transaction_entries
  for select to authenticated using(public.is_workspace_member(workspace_id));

grant select,insert on public.financial_accounts to authenticated;
grant select on public.financial_transactions,public.transaction_entries to authenticated;

create view public.financial_account_balances with (security_invoker = true) as
  select a.id as account_id,a.workspace_id,a.name,a.account_type,a.currency,a.is_active,
    a.opening_balance_minor + coalesce(sum(e.amount_minor),0) as balance_minor
  from public.financial_accounts a
  left join public.transaction_entries e on e.workspace_id = a.workspace_id and e.account_id = a.id
  group by a.id;
grant select on public.financial_account_balances to authenticated;

create function public.financial_monthly_summary(target_workspace uuid,target_month date,target_currency char(3))
returns table(total_income_minor numeric,total_expense_minor numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(t.amount_minor) filter (where t.transaction_type = 'income'),0),
    coalesce(sum(t.amount_minor) filter (where t.transaction_type = 'expense'),0)
  from public.financial_transactions t
  where public.is_workspace_member(target_workspace)
    and t.workspace_id = target_workspace
    and t.currency = target_currency
    and t.occurred_on >= date_trunc('month',target_month)::date
    and t.occurred_on < (date_trunc('month',target_month) + interval '1 month')::date;
$$;
revoke all on function public.financial_monthly_summary(uuid,date,char) from public,anon,authenticated;
grant execute on function public.financial_monthly_summary(uuid,date,char) to authenticated;

create trigger financial_accounts_updated_at before update on public.financial_accounts
  for each row execute function public.set_updated_at();

create function public.record_financial_transaction(
  target_workspace uuid,
  request_key uuid,
  target_type public.financial_transaction_type,
  source_account uuid,
  target_amount_minor bigint,
  target_category uuid,
  target_destination uuid,
  target_occurred_on date,
  target_description text,
  target_notes text default '',
  target_reference text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  new_transaction_id uuid;
  existing_transaction_id uuid;
  source_currency char(3);
  destination_currency char(3);
  source_active boolean;
  destination_active boolean;
  category_type public.financial_category_type;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key is null then raise exception 'A request key is required'; end if;
  if target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991 then
    raise exception 'Enter a valid amount';
  end if;
  if target_occurred_on is null or length(btrim(target_description)) not between 2 and 160
    or length(coalesce(target_notes,'')) > 2000 or length(coalesce(target_reference,'')) > 120 then
    raise exception 'Check the transaction details';
  end if;

  select t.id into existing_transaction_id
    from public.financial_transactions t
    where t.workspace_id = target_workspace and t.request_key = request_key;
  if existing_transaction_id is not null then return existing_transaction_id; end if;

  perform a.id from public.financial_accounts a
    where a.workspace_id = target_workspace and a.id in (source_account,target_destination)
    order by a.id for update;

  select a.currency,a.is_active into source_currency,source_active
    from public.financial_accounts a
    where a.id = source_account and a.workspace_id = target_workspace;
  if source_currency is null or not source_active then raise exception 'Choose an active source account'; end if;

  if target_type = 'transfer' then
    if target_destination is null or target_destination = source_account or target_category is not null then
      raise exception 'Choose a different destination account for this transfer';
    end if;
    select a.currency,a.is_active into destination_currency,destination_active
      from public.financial_accounts a
      where a.id = target_destination and a.workspace_id = target_workspace;
    if destination_currency is null or not destination_active then raise exception 'Choose an active destination account'; end if;
    if destination_currency <> source_currency then raise exception 'Transfers require accounts with the same currency'; end if;
  else
    if target_destination is not null or target_category is null then
      raise exception 'Choose a category for this income or expense';
    end if;
    select c.category_type into category_type
      from public.financial_categories c
      where c.id = target_category and c.workspace_id = target_workspace and c.is_active;
    if category_type is null or category_type::text <> target_type::text then
      raise exception 'Choose a category matching the transaction type';
    end if;
  end if;

  insert into public.financial_transactions(
    workspace_id,request_key,transaction_type,source_account_id,destination_account_id,
    category_id,currency,amount_minor,occurred_on,description,notes,reference,created_by
  ) values (
    target_workspace,request_key,target_type,source_account,target_destination,
    target_category,source_currency,target_amount_minor,target_occurred_on,
    btrim(target_description),coalesce(target_notes,''),coalesce(target_reference,''),current_user_id
  ) on conflict(workspace_id,request_key) do nothing returning id into new_transaction_id;

  if new_transaction_id is null then
    select t.id into new_transaction_id from public.financial_transactions t
      where t.workspace_id = target_workspace and t.request_key = request_key;
    return new_transaction_id;
  end if;

  if target_type = 'income' then
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
      values(target_workspace,new_transaction_id,source_account,target_amount_minor);
    insert into public.transaction_entries(workspace_id,transaction_id,category_id,amount_minor)
      values(target_workspace,new_transaction_id,target_category,-target_amount_minor);
  elsif target_type = 'expense' then
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
      values(target_workspace,new_transaction_id,source_account,-target_amount_minor);
    insert into public.transaction_entries(workspace_id,transaction_id,category_id,amount_minor)
      values(target_workspace,new_transaction_id,target_category,target_amount_minor);
  else
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
      values
        (target_workspace,new_transaction_id,source_account,-target_amount_minor),
        (target_workspace,new_transaction_id,target_destination,target_amount_minor);
  end if;

  return new_transaction_id;
end;
$$;

revoke all on function public.record_financial_transaction(uuid,uuid,public.financial_transaction_type,uuid,bigint,uuid,uuid,date,text,text,text) from public,anon,authenticated;
grant execute on function public.record_financial_transaction(uuid,uuid,public.financial_transaction_type,uuid,bigint,uuid,uuid,date,text,text,text) to authenticated;
