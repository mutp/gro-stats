import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),

  PLAYFAB_TITLE_ID: z.string().optional().default(""),
  PLAYFAB_SECRET_KEY: z.string().optional().default(""),
  PLAYFAB_LOGIN_EVENT_NAME: z.string().optional().default("player_logged_in"),
  // Optional override (rare). If set, should look like: https://<titleId>.playfabapi.com
  PLAYFAB_API_BASE_URL: z.string().optional().default(""),

  APP_TIMEZONE: z.string().optional().default("America/New_York"),

  INGEST_DAYS: z.coerce.number().int().positive().optional().default(60),
  METRICS_DAYS: z.coerce.number().int().positive().optional().default(30),
  BACKFILL_FROM_DATE: z.string().optional().default("")
});

export type Env = z.infer<typeof EnvSchema>;

export const env: Env = EnvSchema.parse(process.env);

