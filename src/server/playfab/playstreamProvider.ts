import type { LoginEvent } from "./types";

type GetPlayStreamEventsRequest = {
  StartTime?: string; // ISO
  EndTime?: string; // ISO
  ContinuationToken?: string;
};

type PlayStreamEvent = {
  EventName?: string;
  Timestamp?: string;
  EntityId?: string;
  EntityType?: string;
  PlayFabId?: string;
  // some events have nested entity info
  Entity?: { Id?: string; Type?: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
};

type GetPlayStreamEventsResponse = {
  Events?: PlayStreamEvent[];
  ContinuationToken?: string;
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function normalizeEventName(name: string) {
  return name.trim().toLowerCase();
}

function extractPlayerId(ev: PlayStreamEvent): string | null {
  // Prefer explicit PlayFabId if present.
  if (typeof ev.PlayFabId === "string" && ev.PlayFabId.length > 0) return ev.PlayFabId;
  if (typeof ev.EntityId === "string" && ev.EntityId.length > 0) return ev.EntityId;
  if (ev.Entity && typeof ev.Entity.Id === "string" && ev.Entity.Id.length > 0) return ev.Entity.Id;

  // Sometimes nested payloads exist.
  const candidates = [
    ev?.PlayerProfile?.PlayerId,
    ev?.PlayerProfile?.PlayerId?.toString?.(),
    ev?.EventData?.EntityId,
    ev?.EventData?.PlayFabId
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.length > 0) return c;
  }
  return null;
}

function extractOccurredAt(ev: PlayStreamEvent): Date | null {
  const ts = ev.Timestamp ?? ev?.EventData?.Timestamp;
  if (typeof ts !== "string") return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export async function fetchLoginEventsPlayStream(params: {
  titleId: string;
  secretKey: string;
  apiBaseUrl?: string;
  from: Date;
  to: Date;
  loginEventName: string; // e.g. "player_logged_in"
  maxPages?: number;
}): Promise<LoginEvent[]> {
  const { titleId, secretKey, from, to, loginEventName } = params;
  const maxPages = params.maxPages ?? 200;

  const baseHost = (params.apiBaseUrl || "").trim() || `https://${titleId}.playfabapi.com`;
  const endpointsToTry = [`${baseHost}/Admin/GetPlayStreamEvents`, `${baseHost}/Server/GetPlayStreamEvents`];
  const wanted = normalizeEventName(loginEventName);

  const out: LoginEvent[] = [];
  let token: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const body: GetPlayStreamEventsRequest = {
      StartTime: from.toISOString(),
      EndTime: to.toISOString(),
      ContinuationToken: token
    };

    let res: Response | null = null;
    let lastErrText = "";
    let usedEndpoint: string | null = null;

    // Try Admin then Server (some titles/operators restrict one or the other).
    for (const endpoint of endpointsToTry) {
      for (let attempt = 0; attempt < 5; attempt++) {
        usedEndpoint = endpoint;
        res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "X-SecretKey": secretKey
          },
          body: JSON.stringify(body)
        });
        if (res.ok) break;

        // Retryable
        if (res.status === 429 || res.status >= 500) {
          await sleep(250 * Math.pow(2, attempt));
          continue;
        }

        // Not retryable; capture text for diagnostics and break to maybe try the other endpoint
        lastErrText = await res.text().catch(() => "");
        break;
      }
      if (res?.ok) break;
      // If endpoint is definitively missing, try the next one
      if (res && res.status !== 404) break;
    }

    if (!res || !res.ok) {
      const status = res?.status ?? -1;
      const text = lastErrText || (await res?.text().catch(() => "")) || "";
      const ep = usedEndpoint ?? "(unknown endpoint)";
      throw new Error(`PlayFab GetPlayStreamEvents failed (${status}) at ${ep}: ${text}`.trim());
    }

    const json = (await res.json()) as GetPlayStreamEventsResponse;

    for (const ev of json.Events ?? []) {
      const en = ev.EventName ? normalizeEventName(ev.EventName) : "";
      if (en !== wanted) continue;
      const playerId = extractPlayerId(ev);
      const occurredAt = extractOccurredAt(ev);
      if (!playerId || !occurredAt) continue;
      out.push({ playerId, occurredAt });
    }

    token = json.ContinuationToken;
    if (!token) break;
  }

  return out;
}

