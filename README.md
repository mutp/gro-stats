# gro-stats

Minimal PlayFab metrics board (responsive web app) for:
- **Daily logged-in players** (from `com.playfab/player_logged_in`)
- **New players** (first-ever login)
- **Returning players**
- **Retention**: D1 / D7 / D30 (new-player cohorts)

No advanced BI, just a simple table + refresh button + last-updated timestamp.

## Run locally

### Prereqs
- Node.js 18+ (recommended 20+)

### Setup
1. Install deps:

```bash
npm install
```

2. Create a local env file:
   - Copy `docs/env.example` → `.env` (do not commit `.env`)
   - Fill in values:
     - `DATABASE_URL` (default sqlite is fine)
     - `PLAYFAB_TITLE_ID` + `PLAYFAB_SECRET_KEY` (optional; if missing, app uses mock data)

3. Create the DB tables:

```bash
npx prisma migrate dev --name init
```

4. Start the dev server:

```bash
npm run dev
```

Open the app at `http://localhost:3000` and click **Refresh** to ingest + compute metrics.

## PlayFab data source
This app ingests login events using PlayFab **Admin PlayStream** endpoint:
- `Admin/GetPlayStreamEvents`

It filters to `player_logged_in` and uses the event timestamp and a player identifier.

If you want to use Insights/ADX queries directly later, see the design doc for the intended Kusto shape:
- `docs/gro-stats-design-and-plan.md`

## Deployment (Render)
Suggested for MVP because it’s a single vendor for web + DB.

High-level steps:
- Create a new Render **Web Service** from this repo
- Set environment variables from `docs/env.example`
- Use Postgres on Render and set `DATABASE_URL` to the Render Postgres connection string
- Run command: `npm run build`
- Start command: `npm run start`

Then use the in-app **Refresh** button to populate metrics.
