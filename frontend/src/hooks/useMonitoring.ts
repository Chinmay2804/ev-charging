
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type {
  Overview,
  ServiceHealth,
  QueueInfo,
} from "../types/monitoring";

export function useMonitoring(enabled: boolean) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [queues, setQueues] = useState<QueueInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!enabled) return;

    try {
      const [overviewResponse, healthResponse, queuesResponse] =
        await Promise.all([
          api.get<Overview>("/monitoring/overview"),
          api.get<ServiceHealth>("/monitoring/health"),
          api.get<QueueInfo[]>("/monitoring/queues"),
        ]);

      setOverview(overviewResponse.data);
      setHealth(healthResponse.data);
      setQueues(queuesResponse.data);
      setError("");
    } catch (err) {
      if (err instanceof Error && "response" in err) {
        const response = (
          err as { response?: { status?: number } }
        ).response;

        if (response?.status === 401 || response?.status === 403) {
          setError("Authentication failed. Please check your JWT token.");
        } else {
          setError("Unable to load monitoring data. Check API availability.");
        }
      } else {
        setError("Unable to connect to the monitoring API.");
      }
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    void refresh();

    const interval = window.setInterval(() => {
      void refresh();
    }, 15000);

    return () => window.clearInterval(interval);
  }, [enabled, refresh]);

  return { overview, health, queues, loading, error, refresh };
}
