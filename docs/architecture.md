# GROWTH architecture and Phase 0 plan

## Architecture summary

Next.js App Router provides server-rendered routes and server-side data access. Supabase Auth is the identity provider; PostgreSQL is the source of truth; Storage holds private attachments. Workspace membership defines the tenant boundary. Every personal record carries `workspace_id`, and PostgreSQL RLS enforces access regardless of UI behavior. The service-role key is reserved for narrowly scoped server operations and is never sent to the browser.

The first usable vertical slice is authentication/onboarding followed by goals, milestones, tasks and habits. Dashboard aggregates are calculated from saved records. UI fixtures are permitted only in an explicitly labeled design preview.

## Domain model

| Domain | Entities | Main relationships |
| --- | --- | --- |
| Identity | profiles, workspaces, workspace_members, user_preferences | User belongs to a workspace through membership |
| Planning | annual_plans, pillars, reviews, review_metrics | Workspace has annual plans; pillars are plan-scoped snapshots |
| Execution | goals, milestones, tasks, habits, habit_logs | Goal belongs to plan and pillar; milestone belongs to goal; task may link to goal/milestone; log belongs to habit |
| Finance | financial_accounts, financial_categories, financial_transactions, transaction_entries, budgets, savings_goals, savings_contributions, debts, debt_payments | Ledger transactions contain balanced account entries; amounts use integer minor units |
| Personal development | achievements, journal_entries, attachments | All are workspace-scoped; journal and files remain private |
| Planning and system | calendar_events, notifications, audit_logs | Events may associate with goals/tasks; audit records are append-oriented |

Goal progress is derived by measurement method: numeric current/target, completed milestones, binary status, linked habit logs, or explicitly noted qualitative updates. Historical plans and their pillar snapshots are retained.

## Security and invariants

- RLS is enabled for every user-data table and policies resolve workspace membership from `auth.uid()`.
- Unique `(workspace_id, year)` prevents duplicate annual plans.
- Onboarding will be transactional and safe to retry using unique constraints/upserts.
- Money is stored in integer minor units with currency on the account/transaction; transfers produce balanced entries.
- Journal content and storage objects are private; signed URLs are issued only after authorization.
- Use `DATE` for date-only planning, `TIMESTAMPTZ` for events, UUID keys, foreign keys and indexes on tenant and query columns.

## Project conventions

- Strict TypeScript; validate input at server boundaries with Zod.
- Keep data access and progress calculations in `src/lib`, presentation in route/components.
- Use migrations as the schema source of truth; do not edit production schema by hand.
- Avoid fake dashboard statistics outside a clearly identified design preview.
- Do not introduce credentials into source control. Keep service-role access server-side.

## Phase checklist

- [x] Establish product architecture and initial relational domains.
- [x] Create Next.js, TypeScript and Tailwind project configuration.
- [x] Define first-pass design tokens and dashboard visual shell.
- [x] Add workspace-scoped core schema and RLS baseline.
- [x] Add Supabase SSR clients, token-refresh proxy and authentication screens.
- [x] Add idempotent workspace, 2027 plan, pillars, categories and preferences bootstrap.
- [x] Add authenticated dashboard backed by the profile, plan and pillar tables.
- [x] Add goal creation, derived progress, milestone tracking and status management.
- [x] Add workspace-scoped task views and goal/milestone associations.
- [x] Add habit creation, daily check-ins and pause/resume controls.
- [x] Add custom pillar management and dashboard module links.
- [x] Apply foundation migrations and complete end-to-end signup and login.
- [ ] Apply the finance ledger migration to the linked Supabase project.
- [ ] Connect password recovery to a configured Supabase email provider.
- [x] Add integer-minor-unit accounts and immutable balanced income, expense and transfer ledger entries.
- [x] Add workspace-protected finance summaries, derived balances and an authenticated finance workspace.
- [x] Add period-based budgets calculated from actual categorized expenses.
- [x] Add savings goals and contributions recorded as linked account transfers.
- [x] Add debt balances and payments with principal separated from interest in the ledger.
- [ ] Apply the finance ledger, budgeting and debt migrations to the linked Supabase project.
- [x] Add a workspace-private achievements timeline, manual entries and automatic capture for completed goals and milestones.
- [x] Add a private author-scoped journal with entry types, mood, tags, search, date filters and editing.
- [x] Add daily, weekly and monthly calendar views with saved events, task dates and goal/milestone deadlines.
- [x] Add private monthly/annual reflection reviews with saved snapshots calculated from actual workspace records.
- [ ] Add reporting, transaction editing/reversals, PWA and production hardening.
