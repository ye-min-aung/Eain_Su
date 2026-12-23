# Architecture

Eain Su is a two-part system: an Expo mobile app and a stateless Express API backed by a MySQL-compatible database. Every choice is constrained by the goal of running the demo at **$0/month with no credit card**.

## System context

```mermaid
flowchart LR
  App[Android app<br/>Expo + React Native]
  API[Express API<br/>Render Free]
  DB[(TiDB Cloud Starter<br/>MySQL-compatible)]
  FCM[Firebase Cloud Messaging]
  Supabase[(Supabase Storage)]
  Cron[cron-job.org<br/>or GitHub Actions]

  App -->|HTTPS JSON| API
  API -->|Prisma 7<br/>MariaDB adapter| DB
  API -->|Firebase Admin| FCM
  API -->|authenticated receipt upload| Supabase
  Cron -->|POST + x-cron-secret| API
```

- The API owns all business rules and database writes. The mobile app never talks to the database.
- The API is stateless: no in-memory sessions, jobs, or uploaded files. Render restarts and sleeps freely.
- The API sends receipts to private Supabase Storage and stores the format in TiDB.
- Scheduled work is triggered from outside the API so nothing depends on a process staying alive.

## Repository layout

```text
mobile/                 Expo Router app (TypeScript)
  app/                  file-based routes; (tabs) holds Home and Settings
  components/           themed UI primitives
  constants/            design tokens
  lib/api.ts            API client and base URL
server/                 Express API (TypeScript, ESM)
  prisma/               schema and migrations
  src/config/           validated environment
  src/db/               Prisma client with the MariaDB adapter
  src/middleware/       auth, tenancy, validation, errors (planned)
  src/routes/           HTTP route definitions
  src/services/         business rules and transactions (planned)
  src/schemas/          Zod request/response schemas (planned)
  tests/                Vitest + Supertest
docs/                   architecture, API contract, ERD, deployment runbook
docker-compose.yml      local MySQL 8.4 with utf8mb4
```

## API layering

```text
request
  -> helmet / CORS / JSON body limit
  -> route
  -> auth middleware (access JWT)
  -> apartment membership + role guard
  -> Zod validation
  -> controller (HTTP concerns only)
  -> service (rules, invariants, transactions)
  -> Prisma
  -> JSON response
  -> not-found / error handler
```

- **Routes** declare paths, middleware, and controllers.
- **Controllers** translate HTTP to service calls; no business rules.
- **Services** own invariants such as "shares must add up to the expense", "the last admin cannot be removed", and "electricity history is append-only". Multi-row writes use `prisma.$transaction`.
- **Prisma** is the data-access layer. There is no separate repository layer until a concrete need appears.
- **Zod** schemas live next to the routes that use them. Unknown write fields are rejected (`.strict()`), so client typos fail loudly.

## Authentication and sessions

### Passwords

- Hashed with **Argon2id** (OWASP baseline), never logged or returned.
- Registration normalizes email to lowercase and enforces a unique index.
- Login returns the same generic `INVALID_CREDENTIALS` error whether the email or the password is wrong.

### Tokens

| Token | Lifetime | Storage | Format |
|---|---|---|---|
| Access | 15 minutes | Mobile memory only | JWT signed with `JWT_ACCESS_SECRET` |
| Refresh | 30 days from login | Expo SecureStore | Opaque 32-byte random value, base64url |

- The database stores only `sha256(refreshToken)` plus metadata; a database leak must not yield usable refresh tokens.
- Every refresh **rotates** the token: the old row is marked revoked and linked to the replacement (`replaced_by_token_id`).
- Tokens share a `family_id`, set to the original refresh row's ID. Rotation and revocation serialize on that row. Reuse before expiry revokes the whole family and the client is signed out.
- Logout revokes the session represented by the refresh token, including a successor created by a concurrent refresh. It is idempotent and returns `204`.
- The mobile app keeps the access token in memory and the refresh token in SecureStore. A single refresh request is shared when several API calls fail at once; a failed refresh clears the session.
- The super-admin portal keeps its session in browser memory and requires sign-in again after access expires.
- Authenticated requests use the user's current suspension status and session version. Suspension revokes refresh tokens and increments the version. An account lock serializes suspension with sign-in and token rotation. A token issued before versioning has version zero.

```mermaid
sequenceDiagram
  participant App
  participant API
  participant DB
  App->>API: POST /api/v1/auth/refresh { refreshToken }
  API->>DB: look up SHA-256 hash
  alt active and unexpired
    API->>DB: revoke old row, insert replacement
    API-->>App: new access + refresh token
  else revoked (reuse) or expired
    API->>DB: revoke token family
    API-->>App: 401 INVALID_TOKEN
  end
```

### Access JWT claims

```json
{
  "sub": "user id",
  "type": "access",
  "version": 0,
  "iss": "eainsu-api",
  "aud": "eainsu-app",
  "jti": "token id",
  "iat": 0,
  "exp": 0
}
```

Apartment roles are deliberately **not** in the JWT. Roles can change at any time, so the API reads `apartment_members` on each request.

## Tenancy and permissions

- Every domain table carries `apartment_id`; every query is scoped through a membership check.
- The route parameter is authoritative. The API never accepts an `apartmentId` in a request body.
- `apartment_members` is the single source of truth for roles.
- Platform administration is authorized separately on every `/api/v1/super-admin` request using the configured user ID allowlist. Directory results expose selected account and household metadata. Status changes and their reasons are recorded in the same transaction as the change.

| Action | Guest | Member | Admin |
|---|---|---|---|
| View apartment, members, tasks, expenses, electricity | yes | yes | yes |
| Create/complete tasks | no | yes | yes |
| Create expenses | no | yes | yes |
| Delete own task | no | yes | yes |
| Delete any task or expense | no | no | yes |
| Rotate invite code, change roles, remove members | no | no | yes |

Invariants enforced by services:

- At least one admin always remains in an apartment.
- The last admin cannot be removed or demoted.
- A member cannot have duplicate membership in the same apartment (`UNIQUE(apartment_id, user_id)`).
- The invite code is globally unique, rotatable, and grants membership only to authenticated users.

## Data conventions

- IDs are opaque CUID strings generated by Prisma. Clients must not parse them.
- Money is an **integer number of kyats** (`amount_mmk BIGINT`); no floats. Each member's share is persisted, not recomputed when read.
- Timestamps are stored in UTC (`DATETIME(3)`). Clients send ISO 8601; the app displays `Asia/Yangon` (UTC+06:30).
- Tables use `utf8mb4_unicode_ci` so Burmese text is stored correctly.
- Enums are MySQL enums managed by Prisma: `ApartmentRole`, `TaskStatus`, `ExpenseCategory`, `ElectricityStatus`.
- Electricity status is append-only. Corrections are new rows, never updates or deletes.
- Deletes that would orphan financial history are restricted; deleting a user is not exposed in the MVP.

See [erd.md](erd.md) for tables, keys, and relationships.

## API conventions

- `GET /health` is unversioned and does not touch the database, so Render can use it while TiDB is cold.
- Domain routes live under `/api/v1`.
- Single resources are returned directly; collections use `{ "items": [...] }`; paginated collections add `"nextCursor"`.
- Errors always use:

  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Invalid request data",
      "details": []
    }
  }
  ```

- Status codes: `200` read/update, `201` create, `204` delete/logout, `400` validation, `401` missing/invalid credentials, `403` role failure, `404` missing or out-of-scope resource, `409` conflict (duplicate email, last admin), `429` rate limited, `500` unexpected.
- `404` is also used when a resource exists but the caller is not a member, so apartment IDs cannot be probed.
- Expense and electricity-history lists use opaque cursor pagination (`limit`, `cursor`). Members and tasks return all rows for the MVP.

The full contract, including request/response schemas, is in [api.md](api.md).

## Mobile architecture

- Expo Router with a `(tabs)` group; screens are files under `app/`.
- `lib/api.ts` resolves `EXPO_PUBLIC_API_URL` (API origin only) and wraps `fetch`. The health card calls `GET /health` with an 8-second abort timeout.
- Theming uses `constants/Colors.ts` and `components/Themed.tsx`, following the OS light/dark setting.
- Planned additions: auth context, SecureStore-backed refresh token, a single-flight refresh queue, and authenticated fetch wrapper.
- Expo Go is enough for JS-only screens. Firebase native modules require an EAS development build.

## Free-tier constraints that shape the design

| Constraint | Consequence |
|---|---|
| Render sleeps after 15 minutes | The first request can take ~1 minute; the app must retry, and `/health` must not depend on the DB |
| Ephemeral disk | No local uploads, SQLite, or generated files that must survive a restart |
| 512 MB RAM / 0.1 CPU | Small connection pool (5), Argon2 parameters tuned to stay responsive, no heavy background work in-process |
| No pre-deploy commands | `prisma migrate deploy` runs from a laptop or GitHub Actions before deploying |
| TiDB scales to zero | The first query can be slow; set request timeouts and avoid per-request `COUNT(*)` |
| No Cloud Functions | FCM sends happen inside the API; scheduled jobs are external HTTP calls |
| 15 EAS builds/month | Build APKs only for demo milestones, not every commit |

## Security baseline

- `helmet`, an explicit CORS allowlist, and a 1 MB JSON body limit are already enabled.
- Secrets live in environment variables, never in git; `.env` is ignored.
- JWT secrets must be at least 32 random bytes. Access and refresh secrets are separate.
- Refresh tokens are hashed at rest and rotated.
- Registration and login each allow 10 requests per client IP per 15 minutes. Refresh allows 60 per minute. The limits use an in-process store. Behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the verified number of proxy hops. The default of `0` uses the direct socket address.
- Prisma parameterizes queries; raw SQL is avoided.
- Logs must not contain passwords, tokens, or full email addresses.
- The API authorizes receipt uploads and signs short-lived downloads from private Supabase Storage.

## Testing and CI

- **Server:** Vitest + Supertest against `createApp()`. Unit tests cover services; integration tests that need MySQL are opt-in through a test database URL.
- **Mobile:** TypeScript and ESLint today; React Native Testing Library is added when interactive screens land.
- **CI:** `.github/workflows/server.yml` runs `npm ci`, typecheck, lint, and tests for `server/**` changes. A mobile workflow follows once EAS builds are configured.
- Migrations are committed to git and applied with `prisma migrate deploy`; never edited after being applied to production.

## Phase boundaries

- **Phase 1:** auth, apartments/members, tasks, expenses/shares/balances, electricity history, mobile screens.
- **Phase 2:** external reminder jobs, task rotation, FCM device tokens, private receipts, settlements, polls/notices.
- **Phase 3:** Myanmar localization, chat, reports, payment integrations, IoT/trust/premium.

Anything in Phase 2 or 3 must not leak into the Phase 1 schema without a migration and a task in `TASKS.md`.
