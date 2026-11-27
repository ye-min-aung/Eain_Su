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
DATABASE_URL=mysql://USER:PASSWORD@HOST:4000/DATABASE?sslaccept=strict&connection_limit=5
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
CLOUDINARY_URL=
CRON_SECRET=
CORS_ORIGIN=
```

Render injects `PORT`. The server must listen on `0.0.0.0` and use `process.env.PORT`, not a hardcoded `localhost:3000`.

Firebase private keys contain newlines. Store the service-account JSON base64-encoded and decode it at startup, or replace newlines with `\n` and normalize them in code.

## 1. Database: TiDB Cloud Starter

1. Create a Starter instance and copy the MySQL connection string.
2. Append `?sslaccept=strict` (required for TiDB Cloud public endpoints) and `connection_limit=5`.
3. Keep Prisma's datasource at `provider = "mysql"`.
4. Run migrations against the production database from your machine or a GitHub Action:

   ```bash
   DATABASE_URL="..." npx prisma migrate deploy
   ```

5. Test migrations against TiDB early. TiDB is MySQL-compatible, not identical; current versions support foreign keys, but verify the generated DDL.

Free Render has no pre-deploy command, so migrations cannot run there automatically. For a single-instance demo, `npx prisma migrate deploy && npm start` as the start command is acceptable; for anything more serious, run migrations from CI before deployment.

TiDB Starter scales to zero when idle, so the first query after inactivity can be slow. Free plans have no production-grade backup guarantee; export data periodically with `mysqldump`.

## 2. API: Render Free Web Service

1. Create a **New Web Service** from the GitHub repo.
2. Set **Root Directory** to `server`.
3. Build command: `npm ci && npm run build`.
4. Start command: `npm start`.
5. Health check path: `/health`.
6. Add the environment variables above.
7. Deploy and verify `https://<service>.onrender.com/health`.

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

## 7. Go-live checklist

- [ ] `/health` returns 200 over HTTPS
- [ ] Production migrations applied
- [ ] Register → login → refresh → logout works after a cold start
- [ ] One image uploads to Cloudinary and downloads in the app
- [ ] Push notification arrives on a physical Android device
- [ ] Cron endpoint rejects missing or wrong `CRON_SECRET`
- [ ] Database export taken
- [ ] Render logs show no secret values

## Avoid

- **Render free Postgres** — expires 30 days after creation.
- **Aiven free MySQL** — new free services stopped Nov 6, 2026; shutdown Dec 21, 2026.
- **Fly.io, Koyeb, Railway, Heroku** — no real free tier or card required.
- **PlanetScale** — no free tier.
- **Firebase Cloud Functions** — Blaze plan and card required.
- **Local uploads, SQLite, in-memory sessions** — incompatible with free Render.

## Future costs

Still $0 for the demo. Later: custom domain (~$10–15/year), Google Play ($25 one-time), Apple Developer ($99/year), Render paid ($7/month), managed database (~$5–19/month).
