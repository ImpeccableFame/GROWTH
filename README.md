# GROWTH

**Growing Intentionally. Living Purposefully.**

GROWTH is a personal growth management system for annual planning, goals, habits, wellbeing, finance, reflection and analytics. The initial audience is one personal user; the data model is workspace-scoped so separate users can be supported safely.

## Current status

The authenticated product includes onboarding, annual plans and pillars, goals with progress and milestones, tasks, habit check-ins, finance accounts and ledger entries, budgets, savings goals, debt payments, achievements, a private journal, calendar events, and monthly and annual reviews. Finance includes cash-flow and category reporting, transaction history and immutable reversals for supported account-ledger entries. Reports summarize saved financial and personal-growth data. Settings cover the user's name, currency, time zone, theme and annual plan start; account data can be exported as private JSON. A minimal installable web app shell works offline without caching private pages or data. The root route sends signed-in users to their dashboard and other visitors to sign-in.

## Stack

- Next.js App Router, React and strict TypeScript
- Tailwind CSS 4
- Supabase PostgreSQL, Auth and Storage
- Zod for input validation

## Setup

1. Install Node.js 20.19 or newer and npm.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and add a Supabase project URL and publishable key.
4. Apply all pending migrations to the linked Supabase project with `npx supabase db push --remote`.
5. Run `npm run dev` and open `http://localhost:3000`.

Authentication requires the Supabase migrations to be applied and the Auth email confirmation redirect allowlist to include `http://localhost:3000/auth/confirm` and your deployed `/auth/confirm` URL. Set `NEXT_PUBLIC_APP_URL` to the deployed origin in production. Configure Supabase Auth SMTP for reliable confirmation and recovery emails. Push reminders require the additional server-only secrets documented below.

## Notifications

The notification inbox stores reminders for tasks due within 24 hours and calendar events starting within one hour. Opening the inbox syncs upcoming reminders directly for the signed-in user. Apply the database changes with `npx supabase db push --remote`. To deliver background reminders while the app is closed, configure a trusted scheduler to call `GET /api/cron/notifications` every 15 minutes with `Authorization: Bearer <CRON_SECRET>`. Set `SUPABASE_SERVICE_ROLE_KEY` and a long random `CRON_SECRET` only in the server environment; never expose either to client code. Without VAPID keys, the scheduler still stores in-app reminders but sends no phone pushes.

For phone push, generate a VAPID key pair with `npx web-push generate-vapid-keys`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (for example `mailto:you@example.com`) in local/deployed environment settings. The private key must remain server-only. Users enable push separately in Settings on each device; iPhone users must first add GROWTH to the Home Screen. Push requires HTTPS and browser permission.

## Supabase

Install the Supabase CLI, authenticate, link the project, then apply migrations with `npx supabase db push --remote`. Local development uses `npx supabase start`. Migrations create workspace isolation, annual plans, pillars, goals, milestones, tasks, habits, habit logs, starter financial categories and preferences, plus an account ledger with RLS enabled. Financial amounts are stored as integer minor units; ledger entries are written atomically, and transfers are not included in income or expense totals. New accounts receive their workspace, active 2027 plan and six pillars transactionally. Generated TypeScript database types can be refreshed with `npm run db:types` after the local Supabase stack is running.

## Architecture

- `src/app`: routes and global presentation
- `src/lib/supabase`: cookie-aware browser and server Supabase clients
- `supabase/migrations`: versioned PostgreSQL schema changes
- `docs/architecture.md`: domain model, security boundary, conventions and roadmap

## Roadmap

1. Foundation: architecture, schema, design tokens, toolchain (implemented).
2. Authentication and idempotent onboarding (implemented).
3. Goals, milestones, tasks and habits (implemented).
4. Finance accounts, income, expenses, transfers, budgets, savings goals, debt tracking, reports and reversible ledger corrections (implemented; linked debt/savings corrections stay in their own records).
5. Achievements, private journal, calendar, monthly/annual reviews, activity reporting and personal data export (implemented).
6. Installable app shell and offline fallback (implemented; private app pages and offline writes are not cached). Apply pending Supabase migrations and configure production hosting, URL allowlists and SMTP before launch.
