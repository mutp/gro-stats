## gro-stats: Design + Implementation Plan (PlayFab Metrics Board)

### Summary
Build a **small, responsive web “metrics board”** for your game using PlayFab data, focused on:
- **Daily logged-in players** (unique players per day; “login” as your definition)
- **New players** (first-ever login date)
- **Returning players**
- **Retention**: D1/D7/D30 for *new-player cohorts*
- A **manual Refresh** button and **Last updated** timestamp to control cost and load

This is intentionally **not** a BI product: no complex slicing/dicing UI, no ad-hoc query builder, no heavy visualization.

---

## Current decisions (from our discussion)
- **Title IDs**: **1** Title ID.
- **“Players logged in”**: use the **PlayFab built-in Insights event** `com.playfab/player_logged_in` (no custom event today).
- **“New players”**: based on **first-ever login**.
- **Timezone/day boundary**: **US Eastern** (use `America/New_York`, including DST) for all “daily” calculations and display.
- **Freshness**: manual **Refresh** button + **Last updated** timestamp; avoid frequent refresh.
- **Refresh scope**: “whatever is safest” → recompute a **rolling window** (suggested: last **30 days**), because late-arriving data can adjust recent days.
- **Geo**: deferred.
- **Access control**: none for now (see Security note below).

---

### Goals (MVP)
- **Fast answers** to: “How many players logged in today/yesterday?”, “How many were new?”, “Are new players coming back D1/D7/D30?”
- **Stable definitions**: the same numbers every time for the same date range.
- **Low operational overhead**: scheduled or manual refresh; cached results; small DB footprint.
- **Secure**: PlayFab secret keys never ship to the browser; dashboard protected behind auth.

### Non-goals (Explicitly out of scope for MVP)
- Advanced charts, funnels, segmentation UI, custom dashboards
- Event-level exploration in the web UI
- Real-time analytics (minute-by-minute)
- Complex cohort exploration (country × platform × build × source, etc.)
- Attribution/marketing ROI

---

## Metric definitions (lock these early)
### “Players logged in” (Daily Logged-in Players / DLP)
**Definition**: count of **unique players** who performed at least one **login/authentication** on a given calendar day.

**Important**: We must choose what data source represents a “login”:
- Option A: a PlayFab event that reliably fires on login (preferred if available)
- Option B: approximate using “any activity” (not your preference)

**Decision for this project**: use PlayFab Insights built-in event **`com.playfab/player_logged_in`**.

### New Players
**Definition**: unique players whose **first-ever login date** equals the day.

### Returning Players
**Definition**: **DLP - New Players** for that day (or computed directly if we have player-level activity).

### Retention (new-player cohorts)
For cohort day \(d\):
- **D1 retention**: fraction of players who were **New** on day \(d\) and also logged in on day \(d+1\)
- **D7 retention**: same for \(d+7\)
- **D30 retention**: same for \(d+30\)

**Output**: store as % and numerator/denominator (e.g. `retained=123`, `cohort=1000`, `rate=12.3%`).

### Timezone
All “days” must use a single timezone definition:
- Typically **UTC** for backend consistency, unless your team needs a local timezone.

**Decision for this project**: use **US Eastern** via IANA timezone `America/New_York` (preferred over “EST” so daylight saving time is handled correctly).

---

## Data source chosen for MVP computations
We will compute all MVP metrics using **PlayFab Insights (Kusto queries)** over the built-in event `com.playfab/player_logged_in`.

Reason:
- PlayFab Reports are often **UTC-day** and may not support **US Eastern** day boundaries reliably.
- Insights gives us the flexibility to group by Eastern day and compute retention accurately.

### Eastern day grouping detail (DST-safe)
In Kusto, day-bucketing should be done using timezone conversion before `startofday(...)`.

**Note**: Kusto timezone identifiers are commonly **Windows** timezone IDs (e.g. `Eastern Standard Time`), not IANA. We will use:
- `Eastern Standard Time` for grouping

If your Insights environment doesn’t accept that string, we’ll fall back to a fixed-offset approach plus a DST table (still automated), but we’ll try the native timezone conversion first.

---

## Computation outline (MVP)
### Daily Logged-in Players (DLP)
- Filter events where `FullName_Namespace == "com.playfab"` and `FullName_Name == "player_logged_in"`
- Group by local Eastern day
- Count distinct player identifier: **`Entity_Id`** where **`Entity_Type == "player"`**

**Assumption (confirmed)**: your Insights rows show the player identifier in the top-level column **`Entity_Id`** (with `Entity_Type = "player"`).

#### Kusto query sketch (for validation in Insights UI)
This is not app code—just the shape of the query we’ll validate in Insights:
- Filter to the event
- Convert UTC timestamp → Eastern local
- `startofday(...)` in local time
- `dcount(Entity_Id)` per day

Example shape (exact column names may differ by table/view):

```kusto
// Daily logged-in players by Eastern day (DST-safe if timezone conversion works)
Table_0
| where FullName_Namespace == "com.playfab" and FullName_Name == "player_logged_in"
| where Entity_Type == "player"
| extend LocalTime = datetime_utc_to_local(Timestamp, "Eastern Standard Time")
| extend Day = startofday(LocalTime)
| summarize LoggedInPlayers = dcount(Entity_Id) by Day
| order by Day desc
```

**Notes**
- In your Insights view, the event time column is named **`Timestamp`** (use this).
- You may also see a `Timestamp` field inside the JSON `EventData`; ignore that and use the top-level **`Timestamp`** column for time filtering/grouping.
- If your cluster exposes a differently-named time column in other tables/views (e.g. `EventTimestamp`), we’ll adjust accordingly.
- If the Insights environment doesn’t support `datetime_utc_to_local(..., "Eastern Standard Time")`, we will use the supported timezone conversion function available in your cluster (same intent).

### New Players (first-ever login)
To compute “new players per day” correctly, we need to know each player’s **first observed login day**.

MVP approach (incremental, safe, small):
- Maintain a DB table `first_login`:
  - `player_id` (unique)
  - `first_login_at` (timestamp)
  - `first_login_day` (date, Eastern)
- On refresh, scan login events for the rolling window and:
  - For each player seen, upsert `first_login_*` only if we’ve never seen that player before
- “New players on day D” = count of players whose `first_login_day == D`

**Important**: If we start tracking today, we can only guarantee correctness for “new players” from our tracking start date forward (which is typically what you want operationally). If you want historical “new players” for all time, we’ll do a one-time backfill.

### Returning Players
`returning_players = logged_in_players - new_players` per day.

### Retention D1/D7/D30 (new-player cohorts)
For each cohort day \(d\):
- Cohort = players with `first_login_day == d`
- Retained at \(d+h\) = count of those players who have a login on day \(d+h\)

We will compute retained counts by querying (or storing) player-day activity within the rolling window plus required lookahead horizons.

Recommended: store minimal `player_day_activity` (player_id, day) derived from the login events, then retention becomes a fast DB join rather than repeated Insights scans.

## Data approach options (choose one)
Retention requires knowing whether a specific player returned on future days. That means we need **player-day activity**, at least internally during computation.

### Option 1 (Recommended): PlayFab Insights / Export → compute in our DB
**How it works**
- Enable PlayFab **Insights** and/or data export (depending on your PlayFab setup).
- Pull daily player login/activity events (or a login-like signal) into our system.
- Compute daily aggregates + retention and store them.

**Pros**
- Best long-term correctness and flexibility
- Enables retention without hacks

**Cons**
- Requires Insights/export setup and permissions

### Option 2: Server-side PlayFab Admin API only (No Insights)
**How it works**
- Call PlayFab Admin endpoints to get counts (if endpoints exist for the metric).

**Pros**
- Quick to get “daily logged-in count” if PlayFab provides it directly

**Cons (big)**
- Often insufficient for retention because you need cohort membership + return checks.
- May require heavy per-player queries (slow, rate-limited, expensive).

### Option 3: Instrument your own login event + store it (if you can update the game)
**How it works**
- On login, the game sends a “login” custom event (or a CloudScript hook records it).
- We store minimal player-day records (playerId + day).

**Pros**
- Very clear “login” definition
- Doesn’t require Insights depending on implementation

**Cons**
- Requires shipping a client update and careful anti-duplication

**Decision note**
We’ll pick the simplest option that supports: DLP + New + Retention reliably.

---

## System architecture (MVP)
### Components
- **Web app (frontend)**: responsive table UI (mobile → desktop)
- **Backend API** (same app or separate service):
  - `GET /api/metrics?from=YYYY-MM-DD&to=YYYY-MM-DD`
  - `POST /api/refresh` to trigger recomputation/fetch
- **Database**: stores computed daily metrics + retention + refresh metadata
- **Ingestion/Compute job**:
  - Manual trigger via refresh button
  - Optional scheduled nightly refresh later

### Data flow (MVP)
1. Refresh triggered
2. Backend fetches needed PlayFab data (or export/Insights)
3. Backend computes:
   - daily DLP/new/returning
   - retention for cohorts whose +1/+7/+30 are now known
4. Store results in DB
5. UI reads aggregated rows only

---

## Storage design (minimal)
### Table: `daily_metrics`
One row per day.
- `day` (date, unique)
- `logged_in_players` (int)
- `new_players` (int)
- `returning_players` (int) (can be derived but store for convenience)
- `last_computed_at` (timestamp)
- `source_version` (string) — useful if definitions change

### Table: `retention_metrics`
One row per cohort day per retention horizon.
- `cohort_day` (date)
- `horizon_days` (int) — 1, 7, 30
- `cohort_size` (int)
- `retained` (int)
- `rate` (float/decimal)
- `computed_at` (timestamp)

### Table: `refresh_runs` (optional but useful)
Audit trail of refresh button usage.
- `started_at`, `finished_at`
- `status` (success/failure)
- `requested_by` (user/email)
- `notes` / `error`

### Optional (internal only): `player_day_activity` (only if needed)
If our data source gives event-level info, we can store:
- `player_id`
- `day`
Unique constraint `(player_id, day)`.

This is the simplest structure to compute retention correctly.

---

## API design (simple + stable)
### `GET /api/metrics`
Returns:
- `range`: from/to
- `lastUpdatedAt` (global most recent compute)
- `rows`: array of daily rows (date + DLP + new + returning)
- `retention`: map keyed by cohort_day or separate array

### `POST /api/refresh`
Triggers recompute.
Returns:
- `startedAt`, `status`
- or if synchronous: `finishedAt`, `lastUpdatedAt`

**Recommended behavior**: refresh should be **debounced**:
- If a refresh ran in the last N minutes, return cached results.

---

## UI (responsive, intentionally boring)
### Layout
Single page with:
- Header: game name, environment (prod/playtest), **Last updated**, Refresh button
- Date range selector (defaults: last 30 days)
- Main table (scrollable on mobile):
  - Date
  - Logged-in players
  - New players
  - Returning players
  - D1 / D7 / D30 (for cohorts where available)
- Optional “Notes” column (manual annotations later)

### UX rules
- No charts required.
- Highlight today/yesterday.
- If retention not available yet for a cohort (e.g., D30 within last 30 days), show `—`.

---

## Security
### Secrets
PlayFab **secret key** must stay server-side:
- stored in environment variables
- never exposed to client

### Auth
Minimum:
- password-protected page (basic auth) or email allowlist
Better:
- Google OAuth with allowlisted emails

**Note**: you said “no need access control for now”. That’s possible, but risky if the site is public because it can:
- expose sensitive business metrics
- enable abuse of the refresh endpoint (rate limits/cost)

If you still want “no auth”, MVP should at least:
- keep refresh behind a server-side “refresh token” env var, or
- restrict by IP/VPN, or
- keep the site internal/unlisted

### Rate limiting
- Refresh endpoint should be protected (auth + cooldown).

---

## Deployment (Glitch replacement)
Recommended combos for “simple web + API + DB”:
- **Vercel** (Next.js) + **Supabase/Neon Postgres**
- **Render** (web service) + managed Postgres
- **Cloudflare Pages/Workers** + managed DB (if you prefer CF ecosystem)

For MVP speed, choose one and keep it boring.

---

## Implementation plan (phased, prevents scope creep)
### Phase 0: Confirm data access + definitions (no code)
- Confirm PlayFab data source for “login”
- Confirm timezone (UTC vs local)
- Confirm environments (one Title ID vs multiple)

### Phase 1: App skeleton + DB + mock data (1–2 days)
- Responsive table UI
- DB schema and seed data
- API endpoints returning mock data
- Refresh button updates “last updated” (still mock)

### Phase 2: Real PlayFab integration (1–3 days, depends on access)
- Implement a “PlayFab provider” layer:
  - `fetchPlayerDailyLogins(from,to)`
  - `fetchFirstLoginDates(...)` or equivalent
- Compute/store daily rows
- Compute/store retention rows

### Phase 3: Hardening (1–2 days)
- Auth, refresh cooldown, audit
- Data quality checks (missing days, spikes)
- CSV export

### Phase 4 (Optional): Playtest cohorts
- Add “playtest window” input (start/end)
- Compute cohort and +1/+7/+30 returns

---

## What “PlayFab access” means (clarification)
To compute these metrics, we need to know **which PlayFab features/APIs we’re allowed to use** and how we authenticate:
- **Title ID**(s) we’ll query (prod/playtest)
- **Secret key** (Admin API access) or other credentials
- Whether **PlayFab Insights / data export** is enabled (often required for retention)
- Which event stream contains the “login” signal (built-in or custom)
- Whether we can access per-player activity data (needed for retention)

In short: “access” = the **permissions + enabled features** that determine whether we can reliably compute D1/D7/D30.

---

## How to find out if PlayFab Insights / Export is enabled
In **PlayFab Game Manager**:
- Look for **Insights** in the left navigation, or under **Add-ons** / **Data**.
- If you see an Insights page, it should show whether it’s **enabled** and whether an **export** destination is configured.

If you tell me what you see in the left nav (or share a screenshot with sensitive info blurred), I’ll point you to the exact menu path.

---

## Open questions (must answer to unblock build)
### A) Data availability (most important)
Resolved:
- Insights access: **yes**
- Secret key access: **yes**
- Login event: **`com.playfab/player_logged_in`**

### B) Environments + scope
Resolved:
- Title IDs: **1**
- Date range: MVP defaults to **last 30 days**

### C) Time + correctness
Resolved:
- Timezone: **US Eastern** (`America/New_York`)

Optional later:
- Exclude dev/test/bot accounts (if you have a list or tagging strategy)

### D) Refresh behavior
Resolved:
- Refresh recompute: **rolling last 30 days** (safest)

Optional later:
- Access control and refresh authorization

### E) Hosting preferences
Default recommendation (beginner friendly):
- **Render** for web hosting + managed Postgres (single vendor, simple ops)

