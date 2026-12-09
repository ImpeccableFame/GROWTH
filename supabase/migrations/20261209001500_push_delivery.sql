-- Track device delivery separately from the in-app inbox so reminders created
-- while viewing the inbox can still be delivered to a subscribed phone.
alter table public.notifications
  add column push_claimed_at timestamptz,
  add column push_sent_at timestamptz;

create index notifications_pending_push_idx
  on public.notifications(scheduled_for)
  where push_sent_at is null;
