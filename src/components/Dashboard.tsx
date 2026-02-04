"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type RetentionRow = {
  cohortDay: string; // YYYY-MM-DD
  horizonDays: number; // 1,7,30
  cohortSize: number;
  retained: number;
  rate: number; // 0..1
};

type DailyRow = {
  day: string; // YYYY-MM-DD
  loggedInPlayers: number;
  newPlayers: number;
  returningPlayers: number;
  retention?: {
    d1?: number | null;
    d7?: number | null;
    d30?: number | null;
  };
};

type MetricsResponse = {
  range: { from: string; to: string };
  lastUpdatedAt: string | null;
  timezone: string;
  rows: DailyRow[];
  retentionRows: RetentionRow[];
};

function fmtInt(n: number) {
  return new Intl.NumberFormat().format(n);
}

function fmtPct01(x: number | null | undefined) {
  if (x == null) return "—";
  return `${(x * 100).toFixed(1)}%`;
}

export default function Dashboard() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/metrics", { cache: "no-store" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `GET /api/metrics failed (${res.status})`);
      }
      const json = (await res.json()) as MetricsResponse;
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `POST /api/refresh failed (${res.status})`);
      }
      await fetchMetrics();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setRefreshing(false);
    }
  }, [fetchMetrics]);

  const summary = useMemo(() => {
    if (!data?.rows?.length) return null;
    const latest = data.rows[data.rows.length - 1];
    return latest;
  }, [data]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">gro-stats</h1>
          <p className="text-sm text-zinc-400">
            Timezone: <span className="text-zinc-200">{data?.timezone ?? "—"}</span>
            {" · "}
            Last updated:{" "}
            <span className="text-zinc-200">
              {data?.lastUpdatedAt ? new Date(data.lastUpdatedAt).toLocaleString() : "—"}
            </span>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
            onClick={onRefresh}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/20 p-4">
          <div className="text-sm text-zinc-400">Logged in (latest day)</div>
          <div className="mt-2 text-3xl font-semibold">{summary ? fmtInt(summary.loggedInPlayers) : "—"}</div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/20 p-4">
          <div className="text-sm text-zinc-400">New players (latest day)</div>
          <div className="mt-2 text-3xl font-semibold">{summary ? fmtInt(summary.newPlayers) : "—"}</div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/20 p-4">
          <div className="text-sm text-zinc-400">Returning (latest day)</div>
          <div className="mt-2 text-3xl font-semibold">{summary ? fmtInt(summary.returningPlayers) : "—"}</div>
        </div>
      </section>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/10">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <div className="text-sm font-medium">Daily metrics</div>
            <div className="text-xs text-zinc-400">
              {data ? `${data.range.from} → ${data.range.to}` : "—"}
            </div>
          </div>
          <div className="text-xs text-zinc-400">{loading ? "Loading…" : ""}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[780px] w-full text-sm">
            <thead className="bg-zinc-900/40 text-zinc-300">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Day</th>
                <th className="px-4 py-3 text-right font-medium">Logged in</th>
                <th className="px-4 py-3 text-right font-medium">New</th>
                <th className="px-4 py-3 text-right font-medium">Returning</th>
                <th className="px-4 py-3 text-right font-medium">D1</th>
                <th className="px-4 py-3 text-right font-medium">D7</th>
                <th className="px-4 py-3 text-right font-medium">D30</th>
              </tr>
            </thead>
            <tbody>
              {data?.rows?.map((r) => (
                <tr key={r.day} className="border-t border-zinc-800/70">
                  <td className="px-4 py-3 text-left font-medium text-zinc-100">{r.day}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtInt(r.loggedInPlayers)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtInt(r.newPlayers)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtInt(r.returningPlayers)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtPct01(r.retention?.d1)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtPct01(r.retention?.d7)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtPct01(r.retention?.d30)}</td>
                </tr>
              ))}
              {!loading && (!data?.rows || data.rows.length === 0) && (
                <tr>
                  <td className="px-4 py-6 text-zinc-400" colSpan={7}>
                    No data yet. Click Refresh to ingest and compute metrics.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

