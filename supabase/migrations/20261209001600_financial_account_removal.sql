-- Preserve ledger history when a financial account is removed from active use.
create function public.remove_financial_account(target_workspace uuid, target_account uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  account_exists boolean;
  has_history boolean;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access is required';
  end if;

  select true into account_exists
  from public.financial_accounts a
  where a.id = target_account and a.workspace_id = target_workspace
  for update;
  if account_exists is distinct from true then raise exception 'Account not found'; end if;

  select exists (
    select 1 from public.financial_transactions t
    where t.workspace_id = target_workspace
      and (t.source_account_id = target_account or t.destination_account_id = target_account)
  ) or exists (
    select 1 from public.savings_goals g
    where g.workspace_id = target_workspace and g.target_account_id = target_account
  ) into has_history;

  if has_history then
    update public.savings_goals g set is_active = false
    where g.workspace_id = target_workspace and g.target_account_id = target_account and g.is_active;
    update public.financial_accounts a set is_active = false
    where a.id = target_account and a.workspace_id = target_workspace;
    return 'archived';
  end if;

  delete from public.financial_accounts a
  where a.id = target_account and a.workspace_id = target_workspace;
  return 'deleted';
end;
$$;
revoke all on function public.remove_financial_account(uuid,uuid) from public,anon,authenticated;
grant execute on function public.remove_financial_account(uuid,uuid) to authenticated;
