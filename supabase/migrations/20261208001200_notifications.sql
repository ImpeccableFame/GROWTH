create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null check (notification_type in ('task_due', 'event_upcoming', 'system')),
  title text not null check (length(trim(title)) between 1 and 160),
  body text not null default '' check (length(body) <= 500),
  href text not null default '/dashboard',
  dedupe_key text not null,
  scheduled_for timestamptz not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists notifications_inbox_idx on public.notifications(user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy notifications_insert_own on public.notifications for insert to authenticated with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy notifications_update_own on public.notifications for update to authenticated using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id)) with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  expiration_time bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy push_subscriptions_insert_own on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy push_subscriptions_update_own on public.push_subscriptions for update to authenticated using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id)) with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
