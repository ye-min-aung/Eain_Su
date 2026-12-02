# Eain Su API

Express + TypeScript API for the Eain Su apartment management app.

## Requirements

- Node.js 22 or newer
- MySQL-compatible database (TiDB Cloud Starter in production)

## Setup

```bash
npm install
cp .env.example .env
npm run db:generate
npm run dev
```

On PowerShell, use `Copy-Item .env.example .env`.

For local MySQL, start the database from the repository root:

```bash
docker compose up -d mysql
```

Docker is optional; any MySQL 8-compatible server works. Docker is not currently installed on the development machine.

## Database

Prisma 7 uses `@prisma/adapter-mariadb` and a generated client at `src/generated/prisma`. The generated directory is gitignored; `npm install` runs `prisma generate` automatically.

```bash
npm run db:generate   # regenerate after schema changes
npm run db:migrate    # create/apply a dev migration (requires DATABASE_URL)
npm run db:deploy     # apply committed migrations (production/TiDB)
npm run db:studio     # inspect data
```

TiDB Cloud requires `?sslaccept=strict` on `DATABASE_URL`; the adapter maps that to a verified TLS connection. Keep the connection pool small (5) on free instances.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start with hot reload |
| `npm run build` | Bundle to `dist/` with tsup |
| `npm start` | Run the bundled server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run check` | Typecheck + lint + tests |
| `npm test` | Run all tests |
| `npm run test:watch` | Run tests in watch mode |
| `npx vitest run tests/health.test.ts` | Run one test file |

TypeScript is pinned to 5.9 because `typescript-eslint` 8 does not support TypeScript 7 yet.

Login and refresh require `JWT_ACCESS_SECRET`. Generate a development value using the command in `.env.example`. The session integration tests run against a migrated, disposable database when `AUTH_TEST_DATABASE_URL` is set. GitHub Actions provisions that database and applies the committed migrations before running the tests.

## Deployment

The service deploys to Render from the root `render.yaml` Blueprint. Build and start commands live there; do not configure them manually unless you are using the fallback path in `docs/deployment.md`.

Apply production migrations from local or CI before deploying:

```bash
npm run db:deploy
```

Free Render has no pre-deploy command, so migrations never run automatically.

## Health check

```http
GET /health
```

Returns `200` with service status. Render uses this as its health check.
