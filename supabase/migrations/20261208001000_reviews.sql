create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  review_type text not null check (review_type in ('monthly','annual')),
  period_start date not null,
  period_end date not null,
  accomplishments text not null default '',
  biggest_achievement text not null default '',
  goals_progress text not null default '',
  struggles text not null default '',
  lessons_learned text not null default '',
  improvements text not null default '',
  next_priorities text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, workspace_id),
  unique(workspace_id, owner_id, review_type, period_start),
  check (period_end >= period_start),
  check (
    (review_type = 'monthly' and period_start = date_trunc('month', period_start)::date and period_end = (date_trunc('month', period_start) + interval '1 month' - interval '1 day')::date)
    or (review_type = 'annual' and extract(month from period_start) = 1 and extract(day from period_start) = 1 and period_end = make_date(extract(year from period_start)::integer, 12, 31))
  )
);

create table public.review_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  review_id uuid not null,
  metric_key text not null check (metric_key in ('goals_completed','milestones_completed','tasks_completed','habit_checkins','achievements_recorded','journal_entries')),
  metric_value numeric(14,2) not null default 0 check (metric_value >= 0),
  unit text not null default 'records',
  calculated_at timestamptz not null default now(),
  unique(review_id, metric_key),
  foreign key (review_id, workspace_id) references public.reviews(id, workspace_id) on delete cascade
);

create index reviews_owner_period_idx on public.reviews(workspace_id, owner_id, period_start desc);
create index review_metrics_review_idx on public.review_metrics(workspace_id, review_id);
alter table public.reviews enable row level security;
alter table public.review_metrics enable row level security;

create policy "Authors can read their reviews" on public.reviews for select to authenticated
  using (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()));
create policy "Authors can read their review metrics" on public.review_metrics for select to authenticated
  using (public.is_workspace_member(workspace_id) and exists (
    select 1 from public.reviews r where r.id = review_metrics.review_id and r.workspace_id = review_metrics.workspace_id and r.owner_id = (select auth.uid())
  ));
grant select on public.reviews, public.review_metrics to authenticated;
create trigger reviews_updated_at before update on public.reviews
  for each row execute function public.set_updated_at();

create function public.save_review(
  target_workspace uuid,
  target_review_type text,
  target_period_start date,
  target_period_end date,
  answer_accomplishments text,
  answer_biggest_achievement text,
  answer_goals_progress text,
  answer_struggles text,
  answer_lessons_learned text,
  answer_improvements text,
  answer_next_priorities text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
  saved_review_id uuid;
  timezone_name text;
  starts_at timestamptz;
  ends_at timestamptz;
  goals_count numeric;
  milestones_count numeric;
  tasks_count numeric;
  habits_count numeric;
  achievements_count numeric;
  journal_count numeric;
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace) then
    raise exception 'Workspace access denied';
  end if;
  if target_review_type not in ('monthly','annual') or target_period_end < target_period_start then
    raise exception 'Invalid review period';
  end if;
  if target_review_type = 'monthly' and (
    target_period_start <> date_trunc('month', target_period_start)::date or
    target_period_end <> (date_trunc('month', target_period_start) + interval '1 month' - interval '1 day')::date
  ) then raise exception 'Invalid monthly period'; end if;
  if target_review_type = 'annual' and (
    extract(month from target_period_start) <> 1 or extract(day from target_period_start) <> 1 or
    target_period_end <> make_date(extract(year from target_period_start)::integer, 12, 31)
  ) then raise exception 'Invalid annual period'; end if;

  select timezone into timezone_name from public.workspaces where id = target_workspace;
  starts_at := target_period_start::timestamp at time zone coalesce(timezone_name, 'Africa/Lagos');
  ends_at := (target_period_end + 1)::timestamp at time zone coalesce(timezone_name, 'Africa/Lagos');

  insert into public.reviews (
    workspace_id, owner_id, review_type, period_start, period_end,
    accomplishments, biggest_achievement, goals_progress, struggles,
    lessons_learned, improvements, next_priorities
  ) values (
    target_workspace, current_user_id, target_review_type, target_period_start, target_period_end,
    answer_accomplishments, answer_biggest_achievement, answer_goals_progress, answer_struggles,
    answer_lessons_learned, answer_improvements, answer_next_priorities
  ) on conflict (workspace_id, owner_id, review_type, period_start) do update set
    period_end = excluded.period_end,
    accomplishments = excluded.accomplishments,
    biggest_achievement = excluded.biggest_achievement,
    goals_progress = excluded.goals_progress,
    struggles = excluded.struggles,
    lessons_learned = excluded.lessons_learned,
    improvements = excluded.improvements,
    next_priorities = excluded.next_priorities,
    updated_at = now()
  returning id into saved_review_id;

  select count(*) into goals_count from public.goals
    where workspace_id = target_workspace and completed_at >= starts_at and completed_at < ends_at;
  select count(*) into milestones_count from public.milestones
    where workspace_id = target_workspace and completed_at >= starts_at and completed_at < ends_at;
  select count(*) into tasks_count from public.tasks
    where workspace_id = target_workspace and completed_at >= starts_at and completed_at < ends_at;
  select count(*) into habits_count from public.habit_logs
    where workspace_id = target_workspace and completed = true and logged_for between target_period_start and target_period_end;
  select count(*) into achievements_count from public.achievements
    where workspace_id = target_workspace and achieved_on between target_period_start and target_period_end;
  select count(*) into journal_count from public.journal_entries
    where workspace_id = target_workspace and owner_id = current_user_id and entry_date between target_period_start and target_period_end;

  delete from public.review_metrics where review_metrics.review_id = saved_review_id;
  insert into public.review_metrics (workspace_id, review_id, metric_key, metric_value, unit) values
    (target_workspace, saved_review_id, 'goals_completed', goals_count, 'records'),
    (target_workspace, saved_review_id, 'milestones_completed', milestones_count, 'records'),
    (target_workspace, saved_review_id, 'tasks_completed', tasks_count, 'records'),
    (target_workspace, saved_review_id, 'habit_checkins', habits_count, 'records'),
    (target_workspace, saved_review_id, 'achievements_recorded', achievements_count, 'records'),
    (target_workspace, saved_review_id, 'journal_entries', journal_count, 'records');
  return saved_review_id;
end $$;

revoke all on function public.save_review(uuid, text, date, date, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.save_review(uuid, text, date, date, text, text, text, text, text, text, text) to authenticated;
