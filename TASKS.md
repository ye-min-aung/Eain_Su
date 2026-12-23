# Implementation Tasks

Workflow: **one task = one commit**. Update the checkbox in the same commit. Each task must include its tests and any docs it changes.

## Conventions

- Commit prefixes: `feat(server)`, `feat(mobile)`, `feat(db)`, `feat(auth)`, `docs`, `ci`, `chore`.
- Run the affected package's typecheck, lint, and tests before committing.
- Never commit `.env`, credentials, or Firebase service-account JSON.
- A task is done only when its endpoint/screen works and its tests pass.
- Deploy only after the local vertical slice is green; free-tier credentials are external blockers.

## Phase 0 — Foundations

- [x] **0.1 Project bootstrap** — flatten the repo, initialize git, add README/AGENTS/deployment runbook and this plan.
  Commit: `chore: initialize project structure and docs`
- [x] **0.2 Server scaffold** — Express + TypeScript, `/health`, environment validation, central error handler, 404 handler, Vitest + Supertest.
  Commit: `feat(server): scaffold Express API with health check`
- [x] **0.3 Server quality gate** — ESLint/typecheck/test scripts and GitHub Actions workflow.
  Commit: `ci: add server typecheck, lint, and test workflow`
- [x] **0.4 Database foundation** — Prisma schema for `User`, `Apartment`, `ApartmentMember`; generated client; initial migration; local MySQL Compose file; `.env.example`.
  Commit: `feat(db): add Prisma schema and database foundation`
- [x] **0.5 Mobile scaffold** — Expo + TypeScript + Expo Router tabs; API client hitting `/health`; `.env.example`.
  Commit: `feat(mobile): scaffold Expo app and API health check`
- [x] **0.6 Architecture and API contract** — `docs/architecture.md`, `docs/api.md` (OpenAPI skeleton), ERD.
  Commit: `docs: add architecture and API contract`
- [x] **0.7 Deployment configuration** — `render.yaml`, production env checklist, migration instructions.
  Commit: `chore: add free-tier deployment configuration`

## Phase 1 — MVP Backend

- [x] **1.1 Registration** — email/password validation, Argon2id hashing, duplicate handling, tests.
  Commit: `feat(auth): add email registration`
- [x] **1.2 Login and tokens** — access JWT, hashed rotating refresh token, logout, tests.
  Commit: `feat(auth): add login, refresh, and logout`
- [x] **1.3 Auth middleware** — bearer auth, `GET /me`, role helpers, tests.
  Commit: `feat(auth): protect routes and expose current user`
- [x] **1.4 Apartments** — create/list/get apartment, rotatable invite code, admin ownership, tests.
  Commit: `feat(apartments): add apartments and invite codes`
- [x] **1.5 Members** — join by invite, list, change role, remove member, last-admin guard, tests.
  Commit: `feat(members): add membership and role management`
- [x] **1.6 Tasks** — CRUD, assignment, completion status, apartment scoping, tests.
  Commit: `feat(tasks): add task management`
- [x] **1.7 Expenses** — one ledger for utility bills and ad-hoc costs, equal/custom shares, balances, tests.
  Commit: `feat(expenses): add shared expense ledger`
- [x] **1.8 Electricity history** — append-only status records, current status, tests.
  Commit: `feat(electricity): add status history`

## Phase 1 — MVP Mobile

- [x] **1.9 Auth flow** — register/login screens, SecureStore refresh token, automatic refresh, sign-out.
  Commit: `feat(mobile): add authentication flow`
- [x] **1.10 Apartment dashboard** — create/join apartment, member summary, current electricity status.
  Commit: `feat(mobile): add apartment dashboard`
- [x] **1.11 Tasks screen** — list, assign, complete, pull-to-refresh.
  Commit: `feat(mobile): add tasks screen`
- [x] **1.12 Expenses screen** — add expense, split preview, balances.
  Commit: `feat(mobile): add expenses screen`
- [x] **1.13 Electricity screen** — toggle status, history list.
  Commit: `feat(mobile): add electricity screen`
- [x] **1.14 Members/profile** — member list, role controls, profile and sign-out.
  Commit: `feat(mobile): add members and profile screens`

## Phase 2 — Smart Features

- [x] **2.1 Reminder jobs** — `CRON_SECRET`-protected endpoint, cron-job.org schedule, tests.
  The production endpoint queues due-chore reminders every 15 minutes. Scheduler history confirmed HTTP 200 on December 11, 2026 and also recorded intermittent output-too-large failures. Push delivery is tracked under 2.3.
  Commit: `feat(jobs): add reminder endpoint`
- [x] **2.2 Task rotation** — weekly assignment generation, idempotency, tests.
  Commit: `feat(tasks): add weekly rotation`
- [ ] **2.3 Push notifications** — FCM token registration, task/bill notifications. On hold.
  Commit: `feat(notifications): add FCM device registration`
- [x] **2.4 Receipt uploads** — private Supabase Storage uploads and expiring receipt links.
  Verified against production on December 11, 2026: JPEG upload, signed URL, download, and `hasReceipt` all succeeded.
  Deployed from `release/mvp-0.1.0` at `c03e4f9` (`feat(server): release household backend and Supabase receipts`).
- [x] **2.5 Settlements** — mark shares paid, who-owes-whom summary.
  Commit: `feat(expenses): add settlement tracking`
- [x] **2.6 Polls and notices** — group decisions and notice board.
  Commit: `feat(community): add polls and notices`

## Phase 3 — Bonus

- [ ] **3.1 Myanmar localization** — `en`/`my` translations, font and line-height fixes.
  The app includes a saved language switch, Burmese core interface copy, and script-aware line spacing. Remaining coverage includes dynamic labels and API errors.
- [x] **3.2 Apartment chat** — household messages with foreground long polling.
- [x] **3.3 Monthly reports** — in-app summary and PDF export. Phone verification remains pending.
- [ ] **3.4 Payment integrations** — KBZ Pay/Wave Money research and integration.
  Provider research is in [docs/payments.md](docs/payments.md). Sandbox and provider approval for member-to-member repayment are pending.
- [ ] **3.5 IoT, trust score, premium** — on hold.

## Household admin web portal

- [x] Serve the responsive portal at `/admin/`. Household admins can review electricity, open chores and balances, switch or create households, manage member roles and access, and replace invite codes.
- [x] Serve a platform portal at `/super-admin/` with searchable directories, account suspension and restoration, and moderation history. Configure the administrator allowlist and apply the migration before deployment.
- [x] Use the Eain Su logo on both portals, on mobile sign-in, and in the Expo icon and splash configuration.

## External blockers

- Resolved: TiDB Cloud, Render, and Supabase are configured; production migrations and the backend release are live.
- Firebase is on hold. Receipts use a private Supabase Storage bucket.
- Docker is not installed locally; use a local MySQL install or TiDB until Docker is available.
