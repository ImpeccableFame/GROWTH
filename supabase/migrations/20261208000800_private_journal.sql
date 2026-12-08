create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 160),
  content text not null check (length(trim(content)) between 1 and 10000),
  entry_type text not null default 'daily'
    check (entry_type in ('daily','gratitude','spiritual','weekly','monthly','lesson','note')),
  entry_date date not null default current_date,
  mood smallint check (mood between 1 and 5),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, workspace_id),
  check (cardinality(tags) <= 12)
);

create index journal_entries_owner_date_idx on public.journal_entries(workspace_id, owner_id, entry_date desc, created_at desc);
create index journal_entries_tags_idx on public.journal_entries using gin(tags);

alter table public.journal_entries enable row level security;
create policy "Authors can read their private journal" on public.journal_entries for select to authenticated
  using (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()));
create policy "Authors can create private journal entries" on public.journal_entries for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()));
create policy "Authors can update their private journal" on public.journal_entries for update to authenticated
  using (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()))
  with check (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()));
create policy "Authors can delete their private journal" on public.journal_entries for delete to authenticated
  using (public.is_workspace_member(workspace_id) and owner_id = (select auth.uid()));
grant select, insert, update, delete on public.journal_entries to authenticated;
create trigger journal_entries_updated_at before update on public.journal_entries
  for each row execute function public.set_updated_at();
