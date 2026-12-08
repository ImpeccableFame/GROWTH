do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_id_workspace_unique'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_id_workspace_unique unique (id, workspace_id);
  end if;
end $$;

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 160),
  description text not null default '',
  event_type text not null default 'personal' check (event_type in ('personal','activity','review')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_all_day boolean not null default false,
  related_goal_id uuid,
  related_task_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, workspace_id),
  check (ends_at > starts_at),
  foreign key (related_goal_id, workspace_id) references public.goals(id, workspace_id) on delete set null (related_goal_id),
  foreign key (related_task_id, workspace_id) references public.tasks(id, workspace_id) on delete set null (related_task_id)
);

create index calendar_events_workspace_start_idx on public.calendar_events(workspace_id, starts_at, ends_at);
create index calendar_events_workspace_goal_idx on public.calendar_events(workspace_id, related_goal_id) where related_goal_id is not null;
create index calendar_events_workspace_task_idx on public.calendar_events(workspace_id, related_task_id) where related_task_id is not null;

alter table public.calendar_events enable row level security;
create policy "Members can view calendar events" on public.calendar_events for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy "Members can create calendar events" on public.calendar_events for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and created_by = (select auth.uid()));
create policy "Members can update calendar events" on public.calendar_events for update to authenticated
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Members can delete calendar events" on public.calendar_events for delete to authenticated
  using (public.is_workspace_member(workspace_id));
grant select, insert, update, delete on public.calendar_events to authenticated;
create trigger calendar_events_updated_at before update on public.calendar_events
  for each row execute function public.set_updated_at();
