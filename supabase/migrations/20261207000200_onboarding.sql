-- Phase 1: idempotent personal workspace onboarding.
create type public.financial_category_type as enum ('income','expense');

create table public.financial_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_type public.financial_category_type not null,
  name text not null,
  description text not null default '',
  icon text not null default 'circle',
  color text not null default '#173C2A',
  is_default boolean not null default false,
  is_active boolean not null default true,
  display_order smallint not null default 1 check(display_order > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,category_type,name)
);
create index financial_categories_workspace_active_idx on public.financial_categories(workspace_id,is_active,category_type,display_order);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  theme text not null default 'light' check(theme in ('light','dark','system')),
  currency char(3) not null default 'NGN',
  timezone text not null default 'Africa/Lagos',
  annual_plan_start_month smallint not null default 1 check(annual_plan_start_month between 1 and 12),
  notifications jsonb not null default '{"email":true,"in_app":true}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,workspace_id)
);
create index user_preferences_workspace_idx on public.user_preferences(workspace_id);

alter table public.financial_categories enable row level security;
alter table public.user_preferences enable row level security;

create policy "Workspace members can read financial categories" on public.financial_categories
  for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Workspace members can add financial categories" on public.financial_categories
  for insert to authenticated with check(public.is_workspace_member(workspace_id));
create policy "Workspace members can update financial categories" on public.financial_categories
  for update to authenticated using(public.is_workspace_member(workspace_id)) with check(public.is_workspace_member(workspace_id));
create policy "Workspace members can remove financial categories" on public.financial_categories
  for delete to authenticated using(public.is_workspace_member(workspace_id));

create policy "Users manage their own preferences" on public.user_preferences
  for all to authenticated
  using(user_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check(user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

grant select,insert,update,delete on public.financial_categories to authenticated;
grant select,insert,update,delete on public.user_preferences to authenticated;

create trigger financial_categories_updated_at before update on public.financial_categories
  for each row execute function public.set_updated_at();
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

create or replace function public.bootstrap_workspace_for_user(target_user uuid, target_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_workspace uuid;
  selected_plan uuid;
begin
  if target_user is null then
    raise exception 'An authenticated user is required';
  end if;

  -- Serialize retries for this user so simultaneous callbacks cannot create duplicate workspaces.
  perform 1 from auth.users u where u.id = target_user for update;

  insert into public.profiles as existing_profile(id,display_name)
    values(target_user,nullif(btrim(target_name),''))
    on conflict(id) do update
      set display_name = coalesce(existing_profile.display_name,excluded.display_name);

  select w.id into selected_workspace
    from public.workspaces w
    where w.created_by = target_user
    order by w.created_at
    limit 1;

  if selected_workspace is null then
    insert into public.workspaces(name,default_currency,timezone,created_by)
      values('Personal workspace','NGN','Africa/Lagos',target_user)
      returning id into selected_workspace;
  end if;

  insert into public.workspace_members(workspace_id,user_id,role)
    values(selected_workspace,target_user,'owner')
    on conflict(workspace_id,user_id) do update set role = 'owner';

  insert into public.annual_plans(workspace_id,year,title,theme,starts_on,ends_on,status)
    values(selected_workspace,2027,'2027 — The Year of Growth','Growing intentionally',
      date '2027-01-01',date '2027-12-31','active')
    on conflict(workspace_id,year) do nothing;

  select ap.id into selected_plan
    from public.annual_plans ap
    where ap.workspace_id = selected_workspace and ap.year = 2027;

  insert into public.pillars(workspace_id,annual_plan_id,short_code,name,description,icon,color,display_order)
  values
    (selected_workspace,selected_plan,'G','God First','Spiritual development, faith and reflection.','leaf','#52765C',1),
    (selected_workspace,selected_plan,'R','Results & Responsibility','Accountability, execution and meaningful achievement.','target','#B89343',2),
    (selected_workspace,selected_plan,'O','Organised Living','Personal organisation, planning and intentional living.','layers','#697F8B',3),
    (selected_workspace,selected_plan,'W','Work Smart','Productivity, focus and effective execution.','zap','#8B715A',4),
    (selected_workspace,selected_plan,'T','Technology','Technical development, learning and career advancement.','cpu','#657098',5),
    (selected_workspace,selected_plan,'H','Health','Physical, mental and emotional wellbeing.','heart','#8D756D',6)
  on conflict(annual_plan_id,short_code) do nothing;

  insert into public.financial_categories(workspace_id,category_type,name,description,icon,color,is_default,display_order)
  values
    (selected_workspace,'income','Salary','Employment income.','briefcase','#52765C',true,1),
    (selected_workspace,'income','Business','Business and freelance income.','store','#697F8B',true,2),
    (selected_workspace,'income','Investment','Interest, dividends and investment returns.','chart-no-axes-combined','#657098',true,3),
    (selected_workspace,'income','Other income','Other money received.','circle-plus','#8B715A',true,4),
    (selected_workspace,'expense','Housing','Rent, utilities and household costs.','house','#697F8B',true,1),
    (selected_workspace,'expense','Food','Groceries and dining.','utensils','#8D756D',true,2),
    (selected_workspace,'expense','Transport','Public transport, fuel and vehicle costs.','car-front','#B89343',true,3),
    (selected_workspace,'expense','Health','Healthcare and wellbeing expenses.','heart-pulse','#52765C',true,4),
    (selected_workspace,'expense','Education','Courses, books and learning costs.','book-open','#657098',true,5),
    (selected_workspace,'expense','Giving','Donations and gifts.','hand-heart','#8B715A',true,6),
    (selected_workspace,'expense','Personal','Personal care and everyday items.','user-round','#8D756D',true,7),
    (selected_workspace,'expense','Savings','Money set aside for future goals.','piggy-bank','#52765C',true,8),
    (selected_workspace,'expense','Other expense','Other spending.','circle-ellipsis','#788078',true,9)
  on conflict(workspace_id,category_type,name) do nothing;

  insert into public.user_preferences(user_id,workspace_id,theme,currency,timezone)
    values(target_user,selected_workspace,'light','NGN','Africa/Lagos')
    on conflict(user_id) do nothing;

  return selected_workspace;
end;
$$;

revoke all on function public.bootstrap_workspace_for_user(uuid,text) from public,anon,authenticated;

create or replace function public.ensure_workspace()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_display_name text;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select p.display_name into current_display_name
    from public.profiles p where p.id = current_user_id;

  return public.bootstrap_workspace_for_user(current_user_id,current_display_name);
end;
$$;
revoke all on function public.ensure_workspace() from public,anon;
grant execute on function public.ensure_workspace() to authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.bootstrap_workspace_for_user(
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name',new.raw_user_meta_data ->> 'full_name')
  );
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public,anon,authenticated;

-- Repair users created before this migration; repeated application is safe.
do $$
declare auth_user record;
begin
  for auth_user in select id,raw_user_meta_data from auth.users loop
    perform public.bootstrap_workspace_for_user(
      auth_user.id,
      coalesce(auth_user.raw_user_meta_data ->> 'name',auth_user.raw_user_meta_data ->> 'full_name')
    );
  end loop;
end;
$$;

