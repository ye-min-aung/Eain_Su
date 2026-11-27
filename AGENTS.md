# AGENTS.md

## Current state
- Project root is this directory, and it is now a git repository. `README.md` is the product source of truth; `TASKS.md` tracks implementation order.
- The server and the Expo mobile scaffold exist; product screens are still being built. Do not assume a command exists until its package and scripts are committed.
- `docs/architecture.md`, `docs/api.md`, and `docs/erd.md` define the Phase 1 design and REST contract. Keep them in sync with schema or endpoint changes.
- This checkout uses a repo-local personal git identity. Do not change the global `user.name`/`user.email`, which belong to the work account.

## Stack
- Mobile: React Native via Expo, TypeScript, Expo Router. Use EAS development builds for Firebase/native push; Expo Go cannot load React Native Firebase.
- Backend: Node.js + Express + TypeScript, Prisma + MySQL, Zod validation.
- Auth: email + password, short-lived access JWT plus a rotating refresh token hashed in the DB.
- Push notifications: Firebase Admin/FCM.
- Data: one expenses ledger (`expenses` + `expense_shares`); utility bills are categories. Electricity status is append-only history.
- Layout: `mobile/`, `server/`, `docs/`. No workspace tooling initially.
- Tenancy: every domain row is scoped by `apartment_id`; membership and roles live in `apartment_members`.

## Data conventions
- MySQL must use `utf8mb4` so Burmese text stores correctly.
- Store money as integer kyats or `DECIMAL`, never a float; persist each member's share instead of recomputing it.
- Store timestamps in UTC and display them in `Asia/Yangon`.

## Deployment (free tier, no card)
- API: Render Free Web Service. `render.yaml` at the repo root is the Blueprint source of truth. Bind `0.0.0.0:$PORT`; free instances sleep after 15 minutes and have an ephemeral disk. No pre-deploy commands on the free plan; the build uses `npm ci --include=dev` so Prisma and tsup are available.
- Database: TiDB Cloud Starter, MySQL-compatible. Keep Prisma's `provider = "mysql"` and append `?sslaccept=strict` to `DATABASE_URL`. It scales to zero, so the first query may also be slow.
- Mobile: Android APK only, built with Expo EAS Free; iOS would require the $99/year Apple Developer Program.
- Images: Cloudinary, never Render's local disk. Push: Firebase Spark/FCM; don't use Cloud Functions (requires Blaze/card).
- Jobs: cron-job.org or GitHub Actions calls a `CRON_SECRET`-protected endpoint; no in-process `node-cron`.
- Run `prisma migrate deploy` from local or CI. Free Render cannot run pre-deploy migrations.
- Full runbook: `docs/deployment.md`.

## Workflow
- Work in `TASKS.md` order. One task per commit, and update the checkbox in the same commit.
- Use conventional commits, e.g. `feat(server): add health endpoint`, `feat(mobile): scaffold Expo app`, `docs: add architecture`.
- Run the affected package's typecheck, lint, and tests before committing. Exact commands are added here as each package lands.
- Keep each commit independently understandable; do not mix server and mobile work in one commit.

## Commands
- On Windows/PowerShell, use `npm.cmd` and `npx.cmd`; the `.ps1` shims are blocked by execution policy.
- Server setup: `cd server && npm install`, then `Copy-Item .env.example .env` on PowerShell.
- Server dev: `cd server && npm run dev`.
- Server checks: `cd server && npm run check` (typecheck + lint + tests).
- Single server test: `cd server && npx.cmd vitest run tests/health.test.ts`.
- Server build/start: `cd server && npm run build && npm start`.
- Local database: from the repo root, `docker compose up -d mysql` (Docker is not installed yet), then `cd server && npm run db:migrate`.
- Prisma generate: `cd server && npm run db:generate`; production migrations: `npm run db:deploy`.
- Prisma 7 uses `@prisma/adapter-mariadb`. The client is generated into `server/src/generated/prisma` (gitignored); run `npm run db:generate` after schema changes.
- Mobile setup: `cd mobile && npm install`, then `Copy-Item .env.example .env`. Set `EXPO_PUBLIC_API_URL` to the API origin (`http://10.0.2.2:3000` on the Android emulator).
- Mobile dev: `cd mobile && npm start` (or `npm run android` / `npm run web`).
- Mobile checks: `cd mobile && npm run check` (typecheck + lint).
- Server TypeScript is pinned to 5.9 because `typescript-eslint` 8 does not support TypeScript 7 yet. Do not upgrade it without upgrading the lint stack. The mobile app uses the TypeScript version required by Expo.
