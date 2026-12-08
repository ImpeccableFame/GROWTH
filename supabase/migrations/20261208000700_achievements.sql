create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pillar_id uuid,
  related_goal_id uuid,
  source_kind text check (source_kind in ('goal', 'milestone')),
  source_id uuid,
  title text not null check (length(trim(title)) between 2 and 160),
  description text not null default '',
  achievement_type text not null default 'personal'
    check (achievement_type in ('personal','career','learning','health','financial','spiritual','goal','milestone','other')),
  achieved_on date not null default current_date,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, workspace_id),
  unique(workspace_id, source_kind, source_id),
  foreign key (pillar_id, workspace_id) references public.pillars(id, workspace_id) on delete set null (pillar_id),
  foreign key (related_goal_id, workspace_id) references public.goals(id, workspace_id) on delete set null (related_goal_id),
  check ((source_kind is null) = (source_id is null))
);

create index achievements_workspace_date_idx on public.achievements(workspace_id, achieved_on desc, created_at desc);
create index achievements_workspace_pillar_date_idx on public.achievements(workspace_id, pillar_id, achieved_on desc);

alter table public.achievements enable row level security;
create policy "Members can view achievements" on public.achievements for select to authenticated using(public.is_workspace_member(workspace_id));
create policy "Members can add achievements" on public.achievements for insert to authenticated with check(public.is_workspace_member(workspace_id) and created_by = (select auth.uid()) and source_kind is null and source_id is null);
create policy "Members can update achievements" on public.achievements for update to authenticated using(public.is_workspace_member(workspace_id)) with check(public.is_workspace_member(workspace_id));
create policy "Members can delete achievements" on public.achievements for delete to authenticated using(public.is_workspace_member(workspace_id) and source_kind is null);
grant select, insert, update, delete on public.achievements to authenticated;
create trigger achievements_updated_at before update on public.achievements for each row execute function public.set_updated_at();

create function public.protect_achievement_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.source_kind is null and new.source_kind is not null then
    raise exception 'Achievement source fields are system managed';
  end if;
  if old.source_kind is not null and (new.source_kind is distinct from old.source_kind or new.source_id is distinct from old.source_id) then
    raise exception 'Achievement source fields are immutable';
  end if;
  return new;
end $$;

create trigger achievements_protect_source before update on public.achievements
for each row execute function public.protect_achievement_source();

create function public.capture_goal_achievement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  workspace_timezone text;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select timezone into workspace_timezone from public.workspaces where id = new.workspace_id;
    insert into public.achievements (
      workspace_id, pillar_id, related_goal_id, source_kind, source_id,
      title, description, achievement_type, achieved_on, created_by
    ) values (
      new.workspace_id, new.pillar_id, new.id, 'goal', new.id,
      new.title, new.description, 'goal',
      coalesce((new.completed_at at time zone coalesce(workspace_timezone, 'Africa/Lagos'))::date, current_date),
      coalesce(auth.uid(), new.created_by)
    ) on conflict (workspace_id, source_kind, source_id) do nothing;
  end if;
  return new;
end $$;

create trigger goals_capture_achievement after update of status on public.goals
for each row execute function public.capture_goal_achievement();

create function public.capture_milestone_achievement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goal_row record;
  workspace_timezone text;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select g.id, g.workspace_id, g.pillar_id, g.created_by, w.timezone
      into goal_row
      from public.goals g join public.workspaces w on w.id = g.workspace_id
      where g.id = new.goal_id and g.workspace_id = new.workspace_id;
    workspace_timezone := goal_row.timezone;
    if goal_row.id is not null then
      insert into public.achievements (
        workspace_id, pillar_id, related_goal_id, source_kind, source_id,
        title, description, achievement_type, achieved_on, created_by
      ) values (
        new.workspace_id, goal_row.pillar_id, goal_row.id, 'milestone', new.id,
        new.title, new.description, 'milestone',
        coalesce((new.completed_at at time zone coalesce(workspace_timezone, 'Africa/Lagos'))::date, current_date),
        coalesce(auth.uid(), goal_row.created_by)
      ) on conflict (workspace_id, source_kind, source_id) do nothing;
    end if;
  end if;
  return new;
end $$;

create trigger milestones_capture_achievement after update of status on public.milestones
for each row execute function public.capture_milestone_achievement();

revoke all on function public.capture_goal_achievement() from public, anon, authenticated;
revoke all on function public.capture_milestone_achievement() from public, anon, authenticated;
revoke all on function public.protect_achievement_source() from public, anon, authenticated;

insert into public.achievements (
  workspace_id, pillar_id, related_goal_id, source_kind, source_id,
  title, description, achievement_type, achieved_on, created_by
)
select g.workspace_id, g.pillar_id, g.id, 'goal', g.id,
  g.title, g.description, 'goal',
  coalesce((g.completed_at at time zone w.timezone)::date, current_date), g.created_by
from public.goals g join public.workspaces w on w.id = g.workspace_id
where g.status = 'completed'
on conflict (workspace_id, source_kind, source_id) do nothing;

insert into public.achievements (
  workspace_id, pillar_id, related_goal_id, source_kind, source_id,
  title, description, achievement_type, achieved_on, created_by
)
select m.workspace_id, g.pillar_id, g.id, 'milestone', m.id,
  m.title, m.description, 'milestone',
  coalesce((m.completed_at at time zone w.timezone)::date, current_date), g.created_by
from public.milestones m
join public.goals g on g.id = m.goal_id and g.workspace_id = m.workspace_id
join public.workspaces w on w.id = m.workspace_id
where m.status = 'completed'
on conflict (workspace_id, source_kind, source_id) do nothing;
