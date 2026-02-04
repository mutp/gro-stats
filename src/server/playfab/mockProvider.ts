import { addDays, subDays } from "date-fns";
import type { LoginEvent } from "./types";

export async function fetchLoginEventsMock(params: {
  from: Date;
  to: Date;
}): Promise<LoginEvent[]> {
  // Deterministic-ish mock: a few players with increasing activity over time.
  const { from, to } = params;
  const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / (24 * 3600 * 1000)));
  const basePlayers = Array.from({ length: 120 }, (_, i) => `mock_player_${i + 1}`);
  const events: LoginEvent[] = [];

  // Ensure some history for "first login" by seeding a few days earlier too
  const start = subDays(from, 10);
  for (let di = 0; di <= days + 10; di++) {
    const day = addDays(start, di);
    // active player count grows slowly
    const activeCount = Math.min(basePlayers.length, 30 + Math.floor(di * 1.2));
    for (let pi = 0; pi < activeCount; pi++) {
      // each active player logs in once per day
      events.push({
        playerId: basePlayers[pi],
        occurredAt: new Date(day.getTime() + ((pi % 24) * 3600 + (pi % 60) * 60) * 1000)
      });
    }
    // introduce new players gradually
    const newPlayers = di < 25 ? 2 : di < 50 ? 1 : 0;
    for (let np = 0; np < newPlayers; np++) {
      const id = `mock_new_${di}_${np}`;
      basePlayers.push(id);
      events.push({
        playerId: id,
        occurredAt: new Date(day.getTime() + (12 * 3600 + np * 60) * 1000)
      });
    }
  }

  return events.filter((e) => e.occurredAt >= from && e.occurredAt <= to);
}

