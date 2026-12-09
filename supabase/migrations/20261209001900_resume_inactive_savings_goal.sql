-- Reuse an inactive goal when its dedicated savings account is selected again.
-- savings_goals.target_account_id is unique even for inactive rows, so a plain
-- INSERT would fail despite the account appearing free in the active-goals UI.
create or replace function public.create_savings_plan_v2(
  target_workspace uuid,
  request_key uuid,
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
  request_key_value uuid := request_key;
  account_currency char(3);
  created_goal uuid;
  existing_goal_active boolean;
  amount_minor_value bigint := target_amount_minor;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;
  if request_key_value is null or length(btrim(coalesce(target_title,''))) not between 2 and 120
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
    target_workspace,request_key_value,btrim(target_title),coalesce(target_description,''),
    amount_minor_value,account_currency,target_account,target_deadline,target_frequency,current_user_id
  ) on conflict(workspace_id,request_key) do nothing returning id into created_goal;

  if created_goal is null then
    select g.id into created_goal from public.savings_goals g
    where g.workspace_id = target_workspace and g.request_key = request_key_value;
  end if;
  return created_goal;
end;
$$;
revoke all on function public.create_savings_plan_v2(uuid,uuid,text,text,bigint,uuid,date,text) from public,anon,authenticated;
grant execute on function public.create_savings_plan_v2(uuid,uuid,text,text,bigint,uuid,date,text) to authenticated;
notify pgrst, 'reload schema';
