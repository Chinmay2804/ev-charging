
import { useEffect, useState } from "react";
import { Activity, Send } from "lucide-react";
import { api } from "../../lib/api";

interface ActiveSession {
  id: string;
  status: "ACTIVE" | "PAUSED";
  started_at: string;
  total_energy_kwh: string;
  station_id: string;
  station_name: string;
}

export default function TelemetrySimulator({
  onSubmitted,
}: {
  onSubmitted: () => void;
}) {
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [meterWh, setMeterWh] = useState("1000");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<ActiveSession[]>("/sessions/active")
      .then(({ data }) => {
        setSessions(data);
        if (data.length) setSessionId(data[0].id);
      })
      .catch(() => {
        setError("Unable to load active sessions.");
      });
  }, []);

  async function submitEvent(event: React.FormEvent) {
    event.preventDefault();

    const selected = sessions.find((session) => session.id === sessionId);
    const reading = Number(meterWh);

    if (!selected) {
      setError("Please select an active session.");
      return;
    }

    if (!Number.isSafeInteger(reading) || reading < 0) {
      setError("Enter a valid meter reading in Wh.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");

    const eventId = `ui-${crypto.randomUUID()}`;

    try {
      await api.post(
        `/stations/${selected.station_id}/telemetry`,
        {
          eventId,
          sessionId: selected.id,
          occurredAt: new Date().toISOString(),
          meterWh: reading,
        },
      );

      setMessage(`Event ${eventId} accepted successfully.`);
      onSubmitted();
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
        err.response?.data?.error ||
        "Unable to submit telemetry event.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="mb-4 flex items-center gap-2">
        <Activity size={18} className="text-cyan-400" />
        <div>
          <h3 className="font-semibold text-white">Telemetry Simulator</h3>
          <p className="text-xs text-slate-500">
            Submit a test meter reading for an active charging session.
          </p>
        </div>
      </div>

      <form onSubmit={submitEvent} className="grid gap-4 md:grid-cols-[1fr_1fr_auto]">
        <label className="space-y-2 text-sm text-slate-400">
          Charging session
          <select
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            disabled={!sessions.length || loading}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-cyan-400"
          >
            {sessions.length === 0 && (
              <option value="">No active sessions available</option>
            )}
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.station_name} · {session.status} · {session.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2 text-sm text-slate-400">
          Meter reading (Wh)
          <input
            type="number"
            min="0"
            step="1"
            required
            value={meterWh}
            onChange={(e) => setMeterWh(e.target.value)}
            disabled={loading}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-cyan-400"
          />
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={loading || !sessions.length}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={15} />
            {loading ? "Sending..." : "Send event"}
          </button>
        </div>
      </form>

      {message && (
        <p className="mt-3 text-xs text-emerald-400">{message}</p>
      )}
      {error && (
        <p className="mt-3 text-xs text-red-400">{error}</p>
      )}
    </section>
  );
}
