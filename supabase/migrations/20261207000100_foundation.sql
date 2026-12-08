-- GROWTH Phase 0: workspace-scoped planning foundation.
create extension if not exists pgcrypto;
create type public.workspace_role as enum ('owner','member');
create type public.annual_plan_status as enum ('draft','active','completed','archived');
create type public.goal_measurement_type as enum ('numeric','milestone','binary','habit','qualitative');
create type public.goal_status as enum ('not_started','in_progress','completed','on_hold','cancelled');
create type public.goal_priority as enum ('low','medium','high','critical');
create type public.milestone_status as enum ('not_started','in_progress','completed','on_hold');
create type public.task_status as enum ('todo','in_progress','completed','cancelled');
create type public.habit_frequency as enum ('daily','weekly','custom');

create function public.set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text, avatar_url text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.workspaces (
  id uuid primary key default gen_random_uuid(), name text not null default 'Personal workspace',
  default_currency char(3) not null default 'NGN', timezone text not null default 'Africa/Lagos',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.workspace_role not null default 'member', created_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

create table public.annual_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  year integer not null check(year between 2000 and 2200), title text not null,
  vision_statement text, theme text, starts_on date not null, ends_on date not null,
  status public.annual_plan_status not null default 'draft',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(workspace_id,year), check(ends_on >= starts_on), unique(id,workspace_id)
);
create index annual_plans_workspace_status_idx on public.annual_plans(workspace_id,status,year desc);

create table public.pillars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  annual_plan_id uuid not null,
  short_code text not null check(length(short_code) between 1 and 8),
  name text not null, description text not null default '', icon text not null default 'circle',
  color text not null default '#173C2A', display_order smallint not null check(display_order > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(annual_plan_id,short_code), unique(annual_plan_id,display_order),
  unique(id,workspace_id),
  foreign key(annual_plan_id,workspace_id) references public.annual_plans(id,workspace_id) on delete restrict
);
create index pillars_workspace_plan_idx on public.pillars(workspace_id,annual_plan_id,display_order);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  annual_plan_id uuid not null, pillar_id uuid not null,
  title text not null, description text not null default '', category text,
  measurement_type public.goal_measurement_type not null, target_value numeric(16,4),
  current_value numeric(16,4), measurement_unit text, starts_on date, deadline date,
  priority public.goal_priority not null default 'medium', status public.goal_status not null default 'not_started',
  manual_progress numeric(5,2) check(manual_progress between 0 and 100), progress_note text,
  completed_at timestamptz, archived_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(annual_plan_id,workspace_id) references public.annual_plans(id,workspace_id) on delete restrict,
  foreign key(pillar_id,workspace_id) references public.pillars(id,workspace_id) on delete restrict,
  unique(id,workspace_id),
  check(deadline is null or starts_on is null or deadline >= starts_on),
  check(measurement_type <> 'numeric' or (target_value is not null and target_value > 0))
);
create index goals_workspace_plan_status_idx on public.goals(workspace_id,annual_plan_id,status) where archived_at is null;
create index goals_workspace_pillar_idx on public.goals(workspace_id,pillar_id);
create index goals_workspace_deadline_idx on public.goals(workspace_id,deadline) where deadline is not null;

create table public.milestones (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
  goal_id uuid not null,
  title text not null, description text not null default '', target_date date,
  status public.milestone_status not null default 'not_started', completed_at timestamptz,
  sort_order integer not null default 0, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id,workspace_id),
  foreign key(goal_id,workspace_id) references public.goals(id,workspace_id) on delete cascade
);
create index milestones_goal_order_idx on public.milestones(goal_id,sort_order);
create index milestones_workspace_date_idx on public.milestones(workspace_id,target_date);

create table public.tasks (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
  goal_id uuid,
  milestone_id uuid,
  title text not null, description text not null default '', priority public.goal_priority not null default 'medium',
  status public.task_status not null default 'todo', due_at timestamptz, completed_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(goal_id,workspace_id) references public.goals(id,workspace_id) on delete set null (goal_id),
  foreign key(milestone_id,workspace_id) references public.milestones(id,workspace_id) on delete set null (milestone_id)
);
create index tasks_workspace_status_due_idx on public.tasks(workspace_id,status,due_at);
create index tasks_goal_idx on public.tasks(goal_id) where goal_id is not null;
create index tasks_milestone_idx on public.tasks(milestone_id) where milestone_id is not null;

create table public.habits (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
  annual_plan_id uuid not null, pillar_id uuid not null, linked_goal_id uuid,
  title text not null, description text not null default '', frequency public.habit_frequency not null default 'daily',
  schedule jsonb not null default '{}'::jsonb, starts_on date not null default current_date, ends_on date,
  target_per_period numeric(8,2) not null default 1 check(target_per_period > 0), is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(annual_plan_id,workspace_id) references public.annual_plans(id,workspace_id) on delete restrict,
  foreign key(pillar_id,workspace_id) references public.pillars(id,workspace_id) on delete restrict,
  foreign key(linked_goal_id,workspace_id) references public.goals(id,workspace_id) on delete set null (linked_goal_id),
  unique(id,workspace_id),
  check(ends_on is null or ends_on >= starts_on)
);
create index habits_workspace_active_idx on public.habits(workspace_id,is_active,annual_plan_id);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
  habit_id uuid not null, logged_for date not null,
  completed boolean not null default true, quantity numeric(12,3), note text,
  created_at timestamptz not null default now(), unique(habit_id,logged_for),
  foreign key(habit_id,workspace_id) references public.habits(id,workspace_id) on delete cascade
);
create index habit_logs_workspace_date_idx on public.habit_logs(workspace_id,logged_for desc);

-- A definer membership check prevents recursive evaluation of membership RLS.
create function public.is_workspace_member(target_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members wm
    where wm.workspace_id = target_workspace and wm.user_id = (select auth.uid()));
$$;
revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;

create function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,display_name)
  values(new.id,coalesce(new.raw_user_meta_data ->> 'name',new.raw_user_meta_data ->> 'full_name'))
  on conflict(id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.annual_plans enable row level security;
alter table public.pillars enable row level security;
alter table public.goals enable row level security;
alter table public.milestones enable row level security;
alter table public.tasks enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;

create policy "Users can view their profile" on public.profiles for select to authenticated using(id = (select auth.uid()));
create policy "Users can update their profile" on public.profiles for update to authenticated using(id = (select auth.uid())) with check(id = (select auth.uid()));
create policy "Members can view workspaces" on public.workspaces for select to authenticated using(public.is_workspace_member(id));
create policy "Members can update workspaces" on public.workspaces for update to authenticated using(public.is_workspace_member(id)) with check(public.is_workspace_member(id));
create policy "Members can view workspace membership" on public.workspace_members for select to authenticated using(user_id = (select auth.uid()) or public.is_workspace_member(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['annual_plans','pillars','goals','milestones','tasks','habits','habit_logs'] loop
    execute format('create policy %I on public.%I for select to authenticated using(public.is_workspace_member(workspace_id))',t || '_select_member',t);
    execute format('create policy %I on public.%I for insert to authenticated with check(public.is_workspace_member(workspace_id))',t || '_insert_member',t);
    execute format('create policy %I on public.%I for update to authenticated using(public.is_workspace_member(workspace_id)) with check(public.is_workspace_member(workspace_id))',t || '_update_member',t);
    execute format('create policy %I on public.%I for delete to authenticated using(public.is_workspace_member(workspace_id))',t || '_delete_member',t);
  end loop;
end $$;

grant select,update on public.profiles to authenticated;
grant select,update on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select,insert,update,delete on public.annual_plans,public.pillars,public.goals,
  public.milestones,public.tasks,public.habits,public.habit_logs to authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles','workspaces','annual_plans','pillars','goals','milestones','tasks','habits'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',t || '_updated_at',t);
  end loop;
end $$;

