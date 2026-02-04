import { env } from "@/server/env";
import type { LoginEvent } from "./types";
import { fetchLoginEventsMock } from "./mockProvider";
import { fetchLoginEventsPlayStream } from "./playstreamProvider";

export async function fetchLoginEvents(params: { from: Date; to: Date }): Promise<{
  events: LoginEvent[];
  source: "playfab_playstream" | "mock";
}> {
  const titleId = env.PLAYFAB_TITLE_ID.trim();
  const secretKey = env.PLAYFAB_SECRET_KEY.trim();
  const loginEventName = (env.PLAYFAB_LOGIN_EVENT_NAME || "player_logged_in").trim();
  const apiBaseUrl = env.PLAYFAB_API_BASE_URL.trim();

  if (titleId && secretKey) {
    const events = await fetchLoginEventsPlayStream({
      titleId,
      secretKey,
      apiBaseUrl: apiBaseUrl || undefined,
      from: params.from,
      to: params.to,
      loginEventName
    });
    return { events, source: "playfab_playstream" };
  }

  const events = await fetchLoginEventsMock(params);
  return { events, source: "mock" };
}

