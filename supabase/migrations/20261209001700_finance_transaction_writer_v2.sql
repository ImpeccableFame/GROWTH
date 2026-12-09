-- A new, simpler RPC for the Finance transaction form. Keep the original
-- writer for existing savings/debt workflows while routing income/expense
-- form submissions through this independently named function.
create function public.save_financial_transaction(
  target_workspace uuid,
  request_key uuid,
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
  request_key_value uuid := request_key;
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
  if request_key_value is null then raise exception 'A request key is required'; end if;
  if target_type not in ('income','expense','transfer') then raise exception 'Choose income, expense, or transfer'; end if;
  if target_amount_minor is null or target_amount_minor < 1 or target_amount_minor > 9007199254740991 then
    raise exception 'Enter a valid positive amount';
  end if;
  if target_occurred_on is null or length(btrim(coalesce(target_description,''))) not between 2 and 160
    or length(coalesce(target_notes,'')) > 2000 or length(coalesce(target_reference,'')) > 120 then
    raise exception 'Check the transaction date and description';
  end if;

  select t.id into saved_id from public.financial_transactions t
  where t.workspace_id = target_workspace and t.request_key = request_key_value;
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
    target_workspace,request_key_value,target_type::public.financial_transaction_type,source_account,target_destination,
    target_category,source_currency,target_amount_minor,target_occurred_on,btrim(target_description),
    coalesce(target_notes,''),coalesce(target_reference,''),current_user_id
  ) on conflict(workspace_id,request_key) do nothing returning id into saved_id;

  if saved_id is null then
    select t.id into saved_id from public.financial_transactions t
      where t.workspace_id = target_workspace and t.request_key = request_key_value;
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
revoke all on function public.save_financial_transaction(uuid,uuid,text,uuid,bigint,uuid,uuid,date,text,text,text) from public,anon,authenticated;
grant execute on function public.save_financial_transaction(uuid,uuid,text,uuid,bigint,uuid,uuid,date,text,text,text) to authenticated;
notify pgrst, 'reload schema';
