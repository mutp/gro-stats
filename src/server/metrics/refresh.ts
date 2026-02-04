import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { fetchLoginEvents } from "@/server/playfab/provider";
import { addDaysToDayString, isoDateOnly, toDayStringInTz } from "@/server/time";
import { subDays } from "date-fns";

function clampDays(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function parseOptionalDateOnly(s: string): Date | null {
  const v = (s || "").trim();
  if (!v) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type RefreshResult = {
  ingestedEvents: number;
  ingestedPlayerDays: number;
  source: "playfab_playstream" | "mock";
  computedDays: number;
  computedRetentionRows: number;
};

export async function refreshAndCompute(): Promise<RefreshResult> {
  const timezone = env.APP_TIMEZONE;
  const ingestDays = clampDays(env.INGEST_DAYS, 7, 3650);
  const metricsDays = clampDays(env.METRICS_DAYS, 7, 365);

  const now = new Date();
  const backfillFrom = parseOptionalDateOnly(env.BACKFILL_FROM_DATE);
  const from = backfillFrom ?? subDays(now, ingestDays);
  const to = now;

  const run = await prisma.refreshRun.create({ data: { status: "running" } });
  await prisma.appState.upsert({
    where: { id: "main" },
    create: { id: "main", timezone, refreshStartedAt: now },
    update: { timezone, refreshStartedAt: now, refreshStatus: "running", refreshError: null }
  });

  try {
    const { events, source } = await fetchLoginEvents({ from, to });

    // Ingest -> PlayerDayActivity, FirstLogin
    let ingestedPlayerDays = 0;
    for (const e of events) {
      const day = toDayStringInTz(e.occurredAt, timezone);
      const playerId = e.playerId;

      // PlayerDayActivity (unique)
      try {
        await prisma.playerDayActivity.create({ data: { playerId, day } });
        ingestedPlayerDays++;
      } catch {
        // unique constraint, ignore
      }

      const existing = await prisma.firstLogin.findUnique({ where: { playerId } });
      if (!existing) {
        await prisma.firstLogin.create({
          data: {
            playerId,
            firstLoginAt: e.occurredAt,
            firstLoginDay: day
          }
        });
      } else if (e.occurredAt < existing.firstLoginAt) {
        await prisma.firstLogin.update({
          where: { playerId },
          data: { firstLoginAt: e.occurredAt, firstLoginDay: day }
        });
      }
    }

    // Compute DailyMetrics for last metricsDays
    const endDay = toDayStringInTz(now, timezone);
    // Approximation: start day computed from now in UTC date space. For perfect tz boundaries,
    // we rely on toDayStringInTz for event->day conversion and use this as a rolling window anchor.
    const startDay = isoDateOnly(subDays(now, metricsDays - 1));

    // Build list of day strings
    const days: string[] = [];
    let d = startDay;
    while (d <= endDay && days.length < metricsDays + 2) {
      days.push(d);
      d = addDaysToDayString(d, 1);
    }

    // DailyMetrics upserts
    for (const day of days) {
      const loggedInPlayers = await prisma.playerDayActivity.count({ where: { day } }); // counts rows, but unique(player,day) ensures distinct
      const newPlayers = await prisma.firstLogin.count({ where: { firstLoginDay: day } });
      const returningPlayers = Math.max(0, loggedInPlayers - newPlayers);
      await prisma.dailyMetrics.upsert({
        where: { day },
        create: { day, loggedInPlayers, newPlayers, returningPlayers },
        update: { loggedInPlayers, newPlayers, returningPlayers, computedAt: new Date() }
      });
    }

    // Retention (cohorts limited to metricsDays window for now; can extend later)
    const horizons = [1, 7, 30] as const;
    let retentionRows = 0;
    for (const cohortDay of days) {
      for (const h of horizons) {
        const targetDay = addDaysToDayString(cohortDay, h);
        // If target day is beyond today, skip
        if (targetDay > endDay) continue;

        // cohort size
        const cohortSize = await prisma.firstLogin.count({ where: { firstLoginDay: cohortDay } });
        if (cohortSize === 0) {
          await prisma.retentionMetrics.upsert({
            where: { cohortDay_horizonDays: { cohortDay, horizonDays: h } },
            create: { cohortDay, horizonDays: h, cohortSize: 0, retained: 0, rate: 0 },
            update: { cohortSize: 0, retained: 0, rate: 0, computedAt: new Date() }
          });
          retentionRows++;
          continue;
        }

        // retained: join first_login cohort with activity on target day
        // Use raw SQL for speed.
        const retainedRes = await prisma.$queryRaw<Array<{ retained: number }>>`
          SELECT COUNT(*) as retained
          FROM FirstLogin fl
          INNER JOIN PlayerDayActivity pda
            ON pda.playerId = fl.playerId
          WHERE fl.firstLoginDay = ${cohortDay}
            AND pda.day = ${targetDay}
        `;
        const retained = Number(retainedRes?.[0]?.retained ?? 0);
        const rate = cohortSize > 0 ? retained / cohortSize : 0;

        await prisma.retentionMetrics.upsert({
          where: { cohortDay_horizonDays: { cohortDay, horizonDays: h } },
          create: { cohortDay, horizonDays: h, cohortSize, retained, rate },
          update: { cohortSize, retained, rate, computedAt: new Date() }
        });
        retentionRows++;
      }
    }

    const finishedAt = new Date();
    await prisma.refreshRun.update({
      where: { id: run.id },
      data: { status: "success", finishedAt }
    });
    await prisma.appState.upsert({
      where: { id: "main" },
      create: { id: "main", timezone, lastUpdatedAt: finishedAt, refreshFinishedAt: finishedAt, refreshStatus: "success" },
      update: { timezone, lastUpdatedAt: finishedAt, refreshFinishedAt: finishedAt, refreshStatus: "success", refreshError: null }
    });

    return {
      ingestedEvents: events.length,
      ingestedPlayerDays,
      source,
      computedDays: days.length,
      computedRetentionRows: retentionRows
    };
  } catch (err) {
    const finishedAt = new Date();
    const msg = err instanceof Error ? err.message : String(err);
    await prisma.refreshRun.update({
      where: { id: run.id },
      data: { status: "error", finishedAt, error: msg }
    });
    await prisma.appState.upsert({
      where: { id: "main" },
      create: { id: "main", timezone, refreshFinishedAt: finishedAt, refreshStatus: "error", refreshError: msg },
      update: { timezone, refreshFinishedAt: finishedAt, refreshStatus: "error", refreshError: msg }
    });
    throw err;
  }
}

