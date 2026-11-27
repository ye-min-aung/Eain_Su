# Free-Tier Deployment Runbook

Target: **$0/month, no credit card, Android only**.

## Stack

| Piece | Service | Free limit |
|---|---|---|
| API | Render Free Web Service | 512 MB RAM, 0.1 CPU, 750 hours/month, sleeps after 15 min |
| Database | TiDB Cloud Starter (MySQL-compatible) | 5 GiB row storage, 50M request units/month |
| Mobile build | Expo EAS Free | 15 Android builds/month, low-priority queue |
| Push | Firebase Spark / FCM | Free; Cloud Functions require Blaze |
| Images | Cloudinary Free | 25 credits/month, ~25 GB storage/bandwidth |
| Scheduled jobs | cron-job.org | Free HTTP scheduler |
| CI | GitHub Actions | Free for public repos; 2,000 min/month private |

## Accounts to create

- GitHub repository containing `server/` and `mobile/`
- Render (no card)
- TiDB Cloud (no card for the first 5 Starter instances)
- Expo (no card)
- Firebase (Spark plan, no card)
- Cloudinary (no card)
- cron-job.org (no card)
- Optional: UptimeRobot for keep-awake/monitoring

## Environment variables

Set these in the Render dashboard, never in git:

```dotenv
# Phase 0-1
DATABASE_URL=mysql://USER:PASSWORD@HOST:4000/DATABASE?sslaccept=strict&connection_limit=5
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
CORS_ORIGIN=*

# Phase 2
CRON_SECRET=
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
CLOUDINARY_URL=
```

| Variable | Required from | Notes |
|---|---|---|
| `DATABASE_URL` | Task 0.4 | TiDB connection string; keep `?sslaccept=strict` |
| `JWT_ACCESS_SECRET` | Task 1.2 | At least 32 random bytes; different from the refresh secret |
| `JWT_REFRESH_SECRET` | Task 1.2 | At least 32 random bytes |
| `CORS_ORIGIN` | Task 1.2 | `*` for the native demo; exact web origin otherwise |
| `CRON_SECRET` | Task 2.1 | Sent as `x-cron-secret` by cron-job.org |
| `FIREBASE_*` | Task 2.3 | Firebase Admin service account |
| `CLOUDINARY_URL` | Task 2.4 | Signed receipt uploads |

Render injects `PORT`; do not set it. The server binds `0.0.0.0` and reads `process.env.PORT`.

`render.yaml` generates both JWT secrets with `generateValue: true`, so they exist before Task 1.2. If you prefer your own, replace them in the dashboard. Rotating either secret invalidates every existing access/refresh token.

Firebase private keys contain newlines. Store the service-account JSON base64-encoded and decode it at startup, or replace newlines with `\n` and normalize them in code.

## 1. Database: TiDB Cloud Starter

1. Create a Starter instance and copy the MySQL connection string.
2. Append `?sslaccept=strict` (required for TiDB Cloud public endpoints) and `connection_limit=5`.
3. Keep Prisma's datasource at `provider = "mysql"`.
4. Run migrations against the production database from your machine or a GitHub Action before the first deploy. See [section 8](#8-migration-runbook).

5. Test migrations against TiDB early. TiDB is MySQL-compatible, not identical; current versions support foreign keys, but verify the generated DDL.

Free Render has no pre-deploy command, so migrations cannot run there automatically. Do not chain `prisma migrate deploy` into the start command: it needs dev dependencies, slows every boot, and hides migration failures behind a failed health check. Apply migrations first, then deploy.

TiDB Starter scales to zero when idle, so the first query after inactivity can be slow. Free plans have no production-grade backup guarantee; export data periodically with `mysqldump`.

## 2. API: Render Free Web Service

### Blueprint (recommended)

`render.yaml` at the repo root is the source of truth for the service: free plan, Singapore region (closest to Myanmar), `server` root directory, build/start commands, health check, and generated JWT secrets.

1. Push the repository to GitHub. Private repositories work.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Apply the detected `render.yaml`.
4. Paste `DATABASE_URL` when prompted. Render generates `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
5. Wait for the build, then open `https://<service>.onrender.com/health`. The URL may add a suffix if `eainsu-api` is taken.
6. If a web client is deployed, replace `CORS_ORIGIN=*` with its exact origin.

If Singapore is unavailable for the free plan, change `region` in `render.yaml` and redeploy.

### Manual service (fallback)

1. Create a **New Web Service** from the GitHub repo.
2. Set **Root Directory** to `server`.
3. Build command: `npm ci --include=dev && npm run build`.
4. Start command: `npm start`.
5. Health check path: `/health`.
6. Add the environment variables above.
7. Deploy and verify `https://<service>.onrender.com/health`.

### Build notes

- `--include=dev` is required. Prisma CLI and tsup are dev dependencies, and Render sets `NODE_ENV=production`, which would otherwise skip them.
- `npm ci` runs the server's `postinstall` hook (`prisma generate`), so the gitignored client exists before the build.
- The build bundles the server to `dist/server.js` with tsup.
- Free Render has no pre-deploy commands. Apply migrations before deploying (section 8).

Free-plan constraints:

- Spins down after 15 minutes without traffic; wake-up takes about a minute.
- Ephemeral filesystem: uploads and local SQLite are lost on restart.
- No shell access and no pre-deploy commands.
- 750 instance hours/month; running 24/7 is close to that limit. Keep it warm only around demos.
- May restart at any time. Never hold sessions or jobs in memory.
- Blocks SMTP ports 25/465/587. Use an HTTPS email API if password-reset email is added.

## 3. Mobile: Android APK

1. Set the API URL at build time:

   ```bash
   EXPO_PUBLIC_API_URL=https://<service>.onrender.com
   ```

   This is the API origin only. The health check is `GET /health`; versioned routes such as `/api/v1/auth/login` are added later.

2. Configure an EAS `preview` profile with `"android": { "buildType": "apk" }`. The default production build is an AAB for Google Play.
3. Build and distribute:

   ```bash
   npx eas-cli build -p android --profile preview
   ```

4. Share the build link or APK directly. No Google Play ($25) or Apple Developer ($99) account is needed.

Expo Go is fine for JS-only development, but it cannot load React Native Firebase. Native push requires an EAS development build.

## 4. Push notifications

- Use Firebase Spark and FCM. The API sends via Firebase Admin; the app registers its FCM token.
- Do not use Firebase Cloud Functions: they require the Blaze plan and a card.
- Store device tokens in the database and delete invalid tokens when FCM rejects them.

## 5. Bill and receipt images

- Upload signed files directly to Cloudinary; store only `secure_url` and `public_id` in MySQL.
- Never write uploads to Render's disk.
- Monitor the 25-credit monthly allowance; transformations consume credits too.

## 6. Scheduled jobs

- Expose `POST /internal/jobs/reminders` (and later `/rotation`) protected by `x-cron-secret`.
- Schedule it with cron-job.org. The request also wakes the sleeping Render instance.
- GitHub Actions scheduled workflows are an alternative.
- Do not use in-process `node-cron`: the free instance sleeps and restarts.
- Make jobs idempotent; retries and overlapping runs are possible.

## 7. Production checklist

### Database

- [ ] TiDB Cloud Starter created in Singapore (or the closest region to the API).
- [ ] `DATABASE_URL` ends with `?sslaccept=strict&connection_limit=5`.
- [ ] `npm run db:deploy` succeeds from local or CI before the first deploy.
- [ ] `npx prisma migrate status` reports "Database schema is up to date".
- [ ] A `mysqldump` export exists; free TiDB has no guaranteed backups.

### API

- [ ] `render.yaml` Blueprint applied and the latest deploy is live.
- [ ] `/health` returns 200 over HTTPS after a cold start.
- [ ] `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are present, different, and at least 32 bytes.
- [ ] `CORS_ORIGIN` is intentionally `*` (native demo) or an exact web origin.
- [ ] `PORT` is not set manually; Render injects it.
- [ ] Render logs contain no secrets, tokens, or Prisma connection errors.

### Mobile

- [ ] APK built with `EXPO_PUBLIC_API_URL=https://<service>.onrender.com` (origin only, no `/api/v1`).
- [ ] Cold-start check: health card turns online after a retry.
- [ ] Register → login → kill app → refresh → logout works against production.
- [ ] Duplicate email and wrong password return safe errors.

### Phase 2 additions

- [ ] `CRON_SECRET` set and the cron endpoint rejects missing/wrong values.
- [ ] Firebase env vars set; a push arrives on a physical Android device.
- [ ] Cloudinary env vars set; a receipt uploads directly and downloads in the app.
- [ ] cron-job.org schedule exists and overlapping runs are safe.
- [ ] Invalid FCM tokens are deleted when FCM rejects them.

## 8. Migration runbook

Production migrations run from a trusted machine or CI. **Never** run `prisma migrate dev` against TiDB: it can reset data.

### First deploy

1. Create the TiDB Starter instance and copy the connection string.
2. Add `?sslaccept=strict&connection_limit=5`.
3. Apply the committed migrations with `db:deploy` (below).
4. Confirm `migrate status`, then deploy the API.

### Apply committed migrations

PowerShell:

```powershell
$env:DATABASE_URL = "mysql://USER:PASSWORD@HOST:4000/DATABASE?sslaccept=strict&connection_limit=5"
cd server
npm.cmd run db:deploy
npx.cmd prisma migrate status
Remove-Item Env:DATABASE_URL
```

Bash:

```bash
export DATABASE_URL="mysql://USER:PASSWORD@HOST:4000/DATABASE?sslaccept=strict&connection_limit=5"
cd server
npm run db:deploy
npx prisma migrate status
unset DATABASE_URL
```

### Rules

- Schema change workflow: edit `prisma/schema.prisma`, run `npm run db:migrate -- --name <change>` against local MySQL, then commit the schema and the new migration together.
- `db:migrate` (`prisma migrate dev`) is local only. `db:deploy` (`prisma migrate deploy`) is for TiDB and CI.
- Never edit a migration that has already been applied. Add a new one.
- Never run `prisma migrate reset` against production.
- Before a destructive migration, take a dump:

  ```bash
  mysqldump --host HOST --port 4000 --user USER --password \
    --ssl-mode=VERIFY_IDENTITY DATABASE > backup.sql
  ```

  Use TiDB's CA certificate if your client requires one.
- If a migration fails, stop deploying, read the generated SQL, and fix forward with a new migration. Restore the dump only if data was lost or corrupted.
- Do not seed production with test accounts or passwords. Demo data is created through the app or API.

## Avoid

- **Render free Postgres** — expires 30 days after creation.
- **Aiven free MySQL** — new free services stopped Nov 6, 2026; shutdown Dec 21, 2026.
- **Fly.io, Koyeb, Railway, Heroku** — no real free tier or card required.
- **PlanetScale** — no free tier.
- **Firebase Cloud Functions** — Blaze plan and card required.
- **Local uploads, SQLite, in-memory sessions** — incompatible with free Render.

## Future costs

Still $0 for the demo. Later: custom domain (~$10–15/year), Google Play ($25 one-time), Apple Developer ($99/year), Render paid ($7/month), managed database (~$5–19/month).
