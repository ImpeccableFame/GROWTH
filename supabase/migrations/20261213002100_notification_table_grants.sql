-- RLS policies filter rows but do not grant SQL privileges on the tables.
-- Signed-in users need these privileges for their own inbox and devices;
-- the existing RLS policies continue to enforce workspace and user ownership.
revoke all on public.notifications, public.push_subscriptions from anon;

grant select, insert, update, delete
  on public.notifications, public.push_subscriptions
  to authenticated;
