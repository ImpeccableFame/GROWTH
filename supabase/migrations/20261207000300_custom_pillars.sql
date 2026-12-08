create function public.create_custom_pillar(
  target_annual_plan uuid,
  target_short_code text,
  target_name text,
  target_description text default '',
  target_icon text default 'circle',
  target_color text default '#173C2A'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan_workspace uuid;
  plan_status public.annual_plan_status;
  next_order smallint;
  new_pillar uuid;
begin
  select ap.workspace_id, ap.status into plan_workspace, plan_status
    from public.annual_plans ap
    where ap.id = target_annual_plan
    for update;

  if plan_workspace is null or not public.is_workspace_member(plan_workspace) then
    raise exception 'Annual plan not found';
  end if;
  if plan_status not in ('draft','active') then
    raise exception 'Historical annual plans cannot be changed';
  end if;

  select coalesce(max(p.display_order),0)::smallint + 1 into next_order
    from public.pillars p where p.annual_plan_id = target_annual_plan;

  insert into public.pillars(workspace_id,annual_plan_id,short_code,name,description,icon,color,display_order)
    values(plan_workspace,target_annual_plan,upper(btrim(target_short_code)),btrim(target_name),
      coalesce(target_description,''),coalesce(target_icon,'circle'),target_color,next_order)
    returning id into new_pillar;

  return new_pillar;
end;
$$;
revoke all on function public.create_custom_pillar(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.create_custom_pillar(uuid,text,text,text,text,text) to authenticated;

