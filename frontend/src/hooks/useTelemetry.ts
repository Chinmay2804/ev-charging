import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type {
  TelemetryHistoryResponse,
  TelemetryStats,
  TelemetryStatus,
} from "../types/telemetry";

const emptyStats: TelemetryStats = {
  total: 0,
  processed: 0,
  pending: 0,
  rejected: 0,
};

export function useTelemetry(page: number, status: TelemetryStatus | "ALL") {
  const [stats, setStats] = useState<TelemetryStats>(emptyStats);
  const [history, setHistory] = useState<TelemetryHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    else setRefreshing(true);

    try {
      const params: { page: number; limit: number; status?: TelemetryStatus } = {
        page,
        limit: 20,
      };

      if (status !== "ALL") params.status = status;

      const [statsResponse, historyResponse] = await Promise.all([
        api.get<TelemetryStats>("/telemetry/stats"),
        api.get<TelemetryHistoryResponse>("/telemetry", { params }),
      ]);

      setStats(statsResponse.data);
      setHistory(historyResponse.data);
      setError("");
    } catch {
      setError("Unable to load telemetry data. Check your connection and authentication.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load(true);
    const interval = window.setInterval(() => void load(false), 15000);
    return () => window.clearInterval(interval);
  }, [load]);

  const refresh = useCallback(() => load(false), [load]);

  return { stats, history, loading, refreshing, error, refresh };
}
