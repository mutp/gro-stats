import { env } from "@/server/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const titleId = env.PLAYFAB_TITLE_ID.trim();
  const secretKeySet = Boolean(env.PLAYFAB_SECRET_KEY.trim());
  const apiBaseUrl = env.PLAYFAB_API_BASE_URL.trim();

  return Response.json({
    playfabConfigured: Boolean(titleId && secretKeySet),
    playfabTitleId: titleId || null,
    playfabTitleIdLength: titleId ? titleId.length : null,
    playfabLoginEventName: (env.PLAYFAB_LOGIN_EVENT_NAME || "player_logged_in").trim(),
    playfabApiBaseUrl: apiBaseUrl || `https://${titleId || "<TITLE_ID>"}.playfabapi.com`,
    timezone: env.APP_TIMEZONE,
    ingestDays: env.INGEST_DAYS,
    metricsDays: env.METRICS_DAYS,
    backfillFromDate: env.BACKFILL_FROM_DATE || null
  });
}

