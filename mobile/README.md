# Eain Su Mobile

Expo + TypeScript + Expo Router app for the Eain Su apartment manager.

## Requirements

- Node.js 22 or newer
- The API running locally (`../server`)
- Android emulator, a physical device with Expo Go, or a web browser

## Setup

```bash
npm install
cp .env.example .env
npm start
```

On PowerShell, use `Copy-Item .env.example .env`.

`EXPO_PUBLIC_API_URL` is the API origin only — no trailing slash and no `/api/v1` suffix. The app calls `GET /health` during startup.

| Where the app runs | API URL |
|---|---|
| Android emulator | `http://10.0.2.2:3000` |
| Physical device on the same Wi-Fi | `http://<your-computer-lan-ip>:3000` |
| Production | `https://<service>.onrender.com` |

Expo Go is enough for JS-only development. Push notifications need an EAS development build because React Native Firebase does not load in Expo Go.

Registration and sign-in require a migrated API with `JWT_ACCESS_SECRET` configured. Native devices retain the refresh token in SecureStore. The browser preview keeps its session in memory, so reloading requires signing in again.

## Commands

| Command | Purpose |
|---|---|
| `npm start` | Start the Expo dev server |
| `npm run android` | Start and open the Android emulator |
| `npm run web` | Start the web build |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run check` | Typecheck + lint |

## Structure

- `app/` — Expo Router routes; `app/(tabs)/` holds the Home and Settings tabs.
- `lib/api.ts` — API client and base URL resolution.
- `components/`, `constants/` — shared UI and theme tokens.
