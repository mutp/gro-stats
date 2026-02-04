import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { isoDateOnly } from "@/server/time";
import { subDays } from "date-fns";

export async function getMetricsBoard(): Promise<{
  range: { from: string; to: string };
  lastUpdatedAt: string | null;
  timezone: string;
  rows: Array<{
    day: string;
    loggedInPlayers: number;
    newPlayers: number;
    returningPlayers: number;
    retention?: { d1?: number | null; d7?: number | null; d30?: number | null };
  }>;
  retentionRows: Array<{
    cohortDay: string;
    horizonDays: number;
    cohortSize: number;
    retained: number;
    rate: number;
  }>;
}> {
  const metricsDays = Math.max(7, Math.min(365, env.METRICS_DAYS));
  const timezone = env.APP_TIMEZONE;
  const to = isoDateOnly(new Date());
  const from = isoDateOnly(subDays(new Date(), metricsDays - 1));

  const state = await prisma.appState.findUnique({ where: { id: "main" } });
  const lastUpdatedAt = state?.lastUpdatedAt ? state.lastUpdatedAt.toISOString() : null;

  const rows = await prisma.dailyMetrics.findMany({
    where: { day: { gte: from, lte: to } },
    orderBy: { day: "asc" }
  });

  const retentionRows = await prisma.retentionMetrics.findMany({
    where: { cohortDay: { gte: from, lte: to } },
    orderBy: [{ cohortDay: "asc" }, { horizonDays: "asc" }]
  });

  const retentionByDay: Record<string, { d1?: number | null; d7?: number | null; d30?: number | null }> = {};
  for (const rr of retentionRows) {
    if (!retentionByDay[rr.cohortDay]) retentionByDay[rr.cohortDay] = {};
    if (rr.horizonDays === 1) retentionByDay[rr.cohortDay].d1 = rr.rate;
    if (rr.horizonDays === 7) retentionByDay[rr.cohortDay].d7 = rr.rate;
    if (rr.horizonDays === 30) retentionByDay[rr.cohortDay].d30 = rr.rate;
  }

  return {
    range: { from, to },
    lastUpdatedAt,
    timezone,
    rows: rows.map((r) => ({
      day: r.day,
      loggedInPlayers: r.loggedInPlayers,
      newPlayers: r.newPlayers,
      returningPlayers: r.returningPlayers,
      retention: retentionByDay[r.day] ?? {}
    })),
    retentionRows: retentionRows.map((r) => ({
      cohortDay: r.cohortDay,
      horizonDays: r.horizonDays,
      cohortSize: r.cohortSize,
      retained: r.retained,
      rate: r.rate
    }))
  };
}

