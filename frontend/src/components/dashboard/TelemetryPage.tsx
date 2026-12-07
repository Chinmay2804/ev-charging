import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Radio,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useTelemetry } from "../../hooks/useTelemetry";
import type { TelemetryStatus } from "../../types/telemetry";
import TelemetrySimulator from "./TelemetrySimulator";

const statusStyles: Record<TelemetryStatus, string> = {
  PROCESSED: "border-emerald-800 bg-emerald-400/10 text-emerald-400",
  PENDING: "border-amber-800 bg-amber-400/10 text-amber-400",
  REJECTED: "border-red-800 bg-red-400/10 text-red-400",
};

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : "—";
}

export default function TelemetryPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<TelemetryStatus | "ALL">("ALL");
  const { stats, history, loading, refreshing, error, refresh } = useTelemetry(page, status);

  function changeStatus(value: TelemetryStatus | "ALL") {
    setStatus(value);
    setPage(1);
  }

  const cards = [
    { label: "Total events", value: stats.total, icon: Radio, color: "text-cyan-400" },
    { label: "Processed", value: stats.processed, icon: CheckCircle2, color: "text-emerald-400" },
    { label: "Pending", value: stats.pending, icon: Clock3, color: "text-amber-400" },
    { label: "Rejected", value: stats.rejected, icon: XCircle, color: "text-red-400" },
  ];

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Telemetry Monitoring</h2>
            <p className="mt-1 text-sm text-slate-500">
              Inspect incoming meter events and their processing status.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-3 rounded-lg border border-red-900 bg-red-950/40 p-4 text-sm text-red-300">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className={`mb-3 flex items-center gap-2 ${color}`}>
                <Icon size={18} />
                <span className="text-sm font-medium text-slate-400">{label}</span>
              </div>
              <p className="text-3xl font-semibold text-white">
                {loading && !history ? "—" : value.toLocaleString("en-IN")}
              </p>
            </div>
          ))}
        </div>
      </section>

      <TelemetrySimulator onSubmitted={() => void refresh()} />

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5">
          <div>
            <h3 className="font-semibold text-white">Event history</h3>
            <p className="mt-1 text-xs text-slate-500">
              {history?.pagination.total.toLocaleString("en-IN") ?? 0} matching records
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-400">
            Status
            <select
              value={status}
              onChange={(event) => changeStatus(event.target.value as TelemetryStatus | "ALL")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            >
              <option value="ALL">All statuses</option>
              <option value="PROCESSED">Processed</option>
              <option value="PENDING">Pending</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Event ID</th>
                <th className="px-5 py-3 font-medium">Session</th>
                <th className="px-5 py-3 font-medium">Meter reading</th>
                <th className="px-5 py-3 font-medium">Occurred at</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading && !history ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">Loading telemetry events...</td></tr>
              ) : history?.data.length ? (
                history.data.map((event) => (
                  <tr key={event.event_id} className="border-t border-slate-800 align-top hover:bg-slate-800/30">
                    <td className="max-w-[220px] break-all px-5 py-4 font-mono text-xs text-slate-300">{event.event_id}</td>
                    <td className="max-w-[180px] break-all px-5 py-4 font-mono text-xs text-slate-400">{event.session_id}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-200">{Number(event.meter_wh).toLocaleString("en-IN")} Wh</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-400">{formatDate(event.occurred_at)}</td>
                    <td className="px-5 py-4">
                      <div className="space-y-1">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[event.processing_status]}`}>
                          {event.processing_status}
                        </span>
                        {event.error && <p className="max-w-[220px] text-xs text-red-400">{event.error}</p>}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No telemetry events found for this filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4">
          <p className="text-xs text-slate-500">
            Page {history?.pagination.page ?? page} of {Math.max(1, history?.pagination.totalPages ?? 1)}
            <span className="mx-2">·</span>Auto-refreshes every 15 seconds
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={!history || page >= history.pagination.totalPages || loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>
      <p className="flex items-center gap-2 text-xs text-slate-600">
        <Activity size={13} /> Duplicate event IDs are deduplicated during ingestion and are not stored as separate history rows.
      </p>
    </div>
  );
}
