-- Use request_token rather than request_key as the RPC parameter name.
-- The old parameter name collided with table columns in PL/pgSQL (SQLSTATE 42702).
create function public.save_financial_transaction_v3(
  target_workspace uuid,
  request_token uuid,
  target_type text,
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
  saved_id uuid;
  source_currency char(3);
  destination_currency char(3);
  source_active boolean;
  destination_active boolean;
  category_kind public.financial_category_type;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_token is null then raise exception 'A request token is required'; end if;
  if target_type not in ('income','expense','transfer') then raise exception 'Choose income, expense, or transfer'; end if;
  if target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991 then
    raise exception 'Enter a valid positive amount';
  end if;
  if target_occurred_on is null or length(btrim(coalesce(target_description,''))) not between 2 and 160
    or length(coalesce(target_notes,'')) > 2000 or length(coalesce(target_reference,'')) > 120 then
    raise exception 'Check the transaction date and description';
  end if;

  select t.id into saved_id from public.financial_transactions t
  where t.workspace_id = target_workspace and t.request_key = request_token;
  if saved_id is not null then return saved_id; end if;

  perform a.id from public.financial_accounts a
  where a.workspace_id = target_workspace and a.id in (source_account,target_destination)
  order by a.id for update;

  select a.currency,a.is_active into source_currency,source_active
  from public.financial_accounts a
  where a.id = source_account and a.workspace_id = target_workspace;
  if source_currency is null or source_active is distinct from true then
    raise exception 'Choose an active source account in this workspace';
  end if;

  if target_type = 'transfer' then
    if target_destination is null or target_destination = source_account or target_category is not null then
      raise exception 'Choose a different destination account for a transfer';
    end if;
    select a.currency,a.is_active into destination_currency,destination_active
    from public.financial_accounts a
    where a.id = target_destination and a.workspace_id = target_workspace;
    if destination_currency is null or destination_active is distinct from true then
      raise exception 'Choose an active destination account in this workspace';
    end if;
    if destination_currency <> source_currency then raise exception 'Transfer accounts must use the same currency'; end if;
  else
    if target_destination is not null or target_category is null then
      raise exception 'Choose a category for this income or expense';
    end if;
    select c.category_type into category_kind from public.financial_categories c
    where c.id = target_category and c.workspace_id = target_workspace and c.is_active;
    if category_kind is null then raise exception 'The selected category is inactive or outside this workspace'; end if;
    if category_kind::text <> target_type then raise exception 'The selected category does not match the transaction type'; end if;
  end if;

  insert into public.financial_transactions(
    workspace_id,request_key,transaction_type,source_account_id,destination_account_id,
    category_id,currency,amount_minor,occurred_on,description,notes,reference,created_by
  ) values (
    target_workspace,request_token,target_type::public.financial_transaction_type,source_account,target_destination,
    target_category,source_currency,target_amount_minor,target_occurred_on,btrim(target_description),
    coalesce(target_notes,''),coalesce(target_reference,''),current_user_id
  ) on conflict(workspace_id,request_key) do nothing returning id into saved_id;

  if saved_id is null then
    select t.id into saved_id from public.financial_transactions t
    where t.workspace_id = target_workspace and t.request_key = request_token;
    return saved_id;
  end if;

  if target_type = 'income' then
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
    values(target_workspace,saved_id,source_account,target_amount_minor);
    insert into public.transaction_entries(workspace_id,transaction_id,category_id,amount_minor)
    values(target_workspace,saved_id,target_category,-target_amount_minor);
  elsif target_type = 'expense' then
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
    values(target_workspace,saved_id,source_account,-target_amount_minor);
    insert into public.transaction_entries(workspace_id,transaction_id,category_id,amount_minor)
    values(target_workspace,saved_id,target_category,target_amount_minor);
  else
    insert into public.transaction_entries(workspace_id,transaction_id,account_id,amount_minor)
    values
      (target_workspace,saved_id,source_account,-target_amount_minor),
      (target_workspace,saved_id,target_destination,target_amount_minor);
  end if;
  return saved_id;
end;
$$;
revoke all on function public.save_financial_transaction_v3(uuid,uuid,text,uuid,bigint,uuid,uuid,date,text,text,text) from public,anon,authenticated;
grant execute on function public.save_financial_transaction_v3(uuid,uuid,text,uuid,bigint,uuid,uuid,date,text,text,text) to authenticated;

create function public.create_savings_plan_v3(
  target_workspace uuid,
  request_token uuid,
  target_title text,
  target_description text,
  target_amount_minor bigint,
  target_account uuid,
  target_deadline date,
  target_frequency text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  account_currency char(3);
  created_goal uuid;
  existing_goal_active boolean;
  amount_minor_value bigint := target_amount_minor;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_token is null or length(btrim(coalesce(target_title,''))) not between 2 and 120
    or length(coalesce(target_description,'')) > 2000
    or amount_minor_value is null or amount_minor_value < 1 or amount_minor_value > 9007199254740991
    or target_deadline is null then
    raise exception 'Check the goal name, target amount, and target date';
  end if;
  if target_frequency is null or target_frequency not in ('weekly','monthly') then
    raise exception 'Choose a weekly or monthly contribution frequency';
  end if;

  select a.currency into account_currency
  from public.financial_accounts a
  where a.id = target_account and a.workspace_id = target_workspace
    and a.account_type = 'savings'::public.financial_account_type and a.is_active
  for update;
  if account_currency is null then raise exception 'Choose an active savings account in this workspace'; end if;

  select g.id,g.is_active into created_goal,existing_goal_active
  from public.savings_goals g
  where g.workspace_id = target_workspace and g.target_account_id = target_account
  for update;

  if created_goal is not null then
    if existing_goal_active then raise exception 'This savings account already has an active goal'; end if;
    update public.savings_goals g set
      title = btrim(target_title),
      description = coalesce(target_description,''),
      target_amount_minor = amount_minor_value,
      currency = account_currency,
      deadline = target_deadline,
      contribution_frequency = target_frequency,
      is_active = true
    where g.id = created_goal and g.workspace_id = target_workspace;
    return created_goal;
  end if;

  insert into public.savings_goals(
    workspace_id,request_key,title,description,target_amount_minor,currency,
    target_account_id,deadline,contribution_frequency,created_by
  ) values (
    target_workspace,request_token,btrim(target_title),coalesce(target_description,''),
    amount_minor_value,account_currency,target_account,target_deadline,target_frequency,current_user_id
  ) on conflict(workspace_id,request_key) do nothing returning id into created_goal;

  if created_goal is null then
    select g.id into created_goal from public.savings_goals g
    where g.workspace_id = target_workspace and g.request_key = request_token;
  end if;
  return created_goal;
end;
$$;
revoke all on function public.create_savings_plan_v3(uuid,uuid,text,text,bigint,uuid,date,text) from public,anon,authenticated;
grant execute on function public.create_savings_plan_v3(uuid,uuid,text,text,bigint,uuid,date,text) to authenticated;

create function public.record_savings_contribution_v2(
  target_workspace uuid,
  request_token uuid,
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
  source_row record;
  existing_id uuid;
  saved_transaction_id uuid;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_token is null or target_amount_minor is null or target_amount_minor < 1
    or target_amount_minor > 9007199254740991 or target_contributed_on is null
    or length(coalesce(target_note,'')) > 500 then
    raise exception 'Check the savings contribution details';
  end if;

  select g.id,g.title,g.target_account_id,g.currency into goal_row
  from public.savings_goals g
  where g.id = target_goal and g.workspace_id = target_workspace and g.is_active
  for update;
  if goal_row.id is null then raise exception 'Choose an active savings goal'; end if;

  select a.id,a.currency into source_row
  from public.financial_accounts a
  where a.id = source_account and a.workspace_id = target_workspace and a.is_active
  for update;
  if source_row.id is null or source_row.id = goal_row.target_account_id then
    raise exception 'Choose a different active source account';
  end if;
  if source_row.currency <> goal_row.currency then raise exception 'Source and savings accounts must use the same currency'; end if;

  select t.id into existing_id from public.financial_transactions t
  where t.workspace_id = target_workspace and t.request_key = request_token;
  if existing_id is not null then
    if exists(select 1 from public.savings_contributions c where c.transaction_id = existing_id and c.goal_id = target_goal) then
      return existing_id;
    end if;
    raise exception 'This request token has already been used';
  end if;

  saved_transaction_id := public.save_financial_transaction_v3(
    target_workspace,request_token,'transfer',source_account,target_amount_minor,null,goal_row.target_account_id,
    target_contributed_on,'Savings contribution: ' || goal_row.title,coalesce(target_note,''),'SAVINGS:' || goal_row.id::text
  );
  insert into public.savings_contributions(workspace_id,goal_id,transaction_id,amount_minor,contributed_on,note)
  values(target_workspace,target_goal,saved_transaction_id,target_amount_minor,target_contributed_on,coalesce(target_note,''))
  on conflict(transaction_id) do nothing;
  return saved_transaction_id;
end;
$$;
revoke all on function public.record_savings_contribution_v2(uuid,uuid,uuid,uuid,bigint,date,text) from public,anon,authenticated;
grant execute on function public.record_savings_contribution_v2(uuid,uuid,uuid,uuid,bigint,date,text) to authenticated;
notify pgrst, 'reload schema';
