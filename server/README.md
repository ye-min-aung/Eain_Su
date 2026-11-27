# Eain Su API

Express + TypeScript API for the Eain Su apartment management app.

## Requirements

- Node.js 22 or newer
- MySQL-compatible database (TiDB Cloud Starter in production)

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

On PowerShell, use `Copy-Item .env.example .env`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start with hot reload |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | TypeScript check |
| `npm test` | Run all tests |
| `npm run test:watch` | Run tests in watch mode |
| `npx vitest run tests/health.test.ts` | Run one test file |

## Health check

```http
GET /health
```

Returns `200` with service status. Render uses this as its health check.
