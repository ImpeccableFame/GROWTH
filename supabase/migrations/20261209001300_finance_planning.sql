-- Add planning cadence without replacing or rewriting existing savings records.
alter table public.savings_goals
  add column contribution_frequency text not null default 'monthly'
    check (contribution_frequency in ('weekly','monthly'));

create function public.create_savings_goal_plan(
  target_workspace uuid,
  request_key uuid,
  target_title text,
  target_description text,
  target_amount_minor bigint,
  target_currency char(3),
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
  created_goal uuid;
begin
  if target_frequency not in ('weekly','monthly') then
    raise exception 'Choose a weekly or monthly contribution frequency';
  end if;

  created_goal := public.create_savings_goal(
    target_workspace, request_key, target_title, target_description,
    target_amount_minor, target_currency, target_account, target_deadline
  );

  update public.savings_goals
    set contribution_frequency = target_frequency
    where id = created_goal and workspace_id = target_workspace;

  return created_goal;
end;
$$;
revoke all on function public.create_savings_goal_plan(uuid,uuid,text,text,bigint,char,uuid,date,text) from public,anon;
grant execute on function public.create_savings_goal_plan(uuid,uuid,text,text,bigint,char,uuid,date,text) to authenticated;
