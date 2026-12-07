import { Activity, AlertTriangle, CheckCircle2, Clock3, Layers3 } from "lucide-react";
import ServiceStatus from "./ServiceStatus";
import type { QueueInfo, ServiceHealth } from "../../types/monitoring";

interface InfrastructurePageProps {
  health: ServiceHealth | null;
  queues: QueueInfo[];
  lastUpdated: string | null;
  error: string;
}

const expectedQueues = [
  "telemetry.ingest",
  "telemetry.retry",
  "telemetry.dead-letter",
];

export default function InfrastructurePage({
  health,
  queues,
  lastUpdated,
  error,
}: InfrastructurePageProps) {
  const queueByName = new Map(queues.map((queue) => [queue.name, queue]));
  const totalMessages = queues.reduce((total, queue) => total + queue.messages, 0);
  const totalConsumers = queues.reduce((total, queue) => total + queue.consumers, 0);
  const deadLetterMessages = queueByName.get("telemetry.dead-letter")?.messages ?? 0;

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-5">
          <h2 className="text-xl font-semibold text-white">Infrastructure</h2>
          <p className="mt-1 text-sm text-slate-500">
            Monitor dependencies and telemetry message queues.
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-3 rounded-lg border border-red-900 bg-red-950/40 p-4 text-sm text-red-300">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <SummaryCard
            label="Queued messages"
            value={totalMessages}
            detail="Across reported queues"
            icon={<Layers3 size={19} />}
          />
          <SummaryCard
            label="Active consumers"
            value={totalConsumers}
            detail="RabbitMQ queue consumers"
            icon={<Activity size={19} />}
          />
          <SummaryCard
            label="Dead-letter messages"
            value={deadLetterMessages}
            detail="Messages requiring investigation"
            icon={<AlertTriangle size={19} />}
            warning={deadLetterMessages > 0}
          />
        </div>
      </section>

      <section>
        <h3 className="mb-4 text-lg font-semibold text-white">Service health</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {health ? (
            <>
              <ServiceStatus name="PostgreSQL" status={health.services.database} />
              <ServiceStatus name="Redis" status={health.services.redis} />
              <ServiceStatus name="RabbitMQ" status={health.services.rabbitmq} />
            </>
          ) : (
            <p className="text-sm text-slate-500">Service health information is unavailable.</p>
          )}
        </div>
      </section>

      <section>
        <div className="mb-4">
          <h3 className="text-lg font-semibold text-white">Telemetry queues</h3>
          <p className="mt-1 text-sm text-slate-500">
            Ready messages and active consumers reported by RabbitMQ.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800">
          <div className="grid grid-cols-[minmax(0,1fr)_100px_110px] gap-3 bg-slate-900 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Queue</span>
            <span className="text-right">Ready</span>
            <span className="text-right">Consumers</span>
          </div>
          {expectedQueues.map((name) => {
            const queue = queueByName.get(name);
            return (
              <div key={name} className="grid grid-cols-[minmax(0,1fr)_100px_110px] items-center gap-3 border-t border-slate-800 bg-slate-950 px-4 py-4">
                <div className="min-w-0">
                  <p className="break-all text-sm font-medium text-slate-200">{name}</p>
                  {!queue && <p className="mt-1 text-xs text-amber-400">Not returned by monitoring API</p>}
                </div>
                <span className={`text-right text-sm font-semibold ${(queue?.messages ?? 0) > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                  {queue?.messages ?? "—"}
                </span>
                <span className="text-right text-sm text-slate-300">{queue?.consumers ?? "—"}</span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Ready is the number of messages waiting to be delivered. Consumer count is not a count of worker containers; it reports consumers registered on the queues.
        </p>
      </section>

      <div className="flex items-center gap-2 border-t border-slate-800 pt-4 text-xs text-slate-500">
        <Clock3 size={14} />
        Last monitoring update: {lastUpdated ? new Date(lastUpdated).toLocaleString() : "Unavailable"}
        <span>·</span>
        Refreshes automatically every 15 seconds
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  icon,
  warning = false,
}: {
  label: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
  warning?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className={`mb-3 flex items-center gap-2 ${warning ? "text-amber-400" : "text-cyan-400"}`}>
        {icon}
        <span className="text-sm font-medium text-slate-400">{label}</span>
      </div>
      <p className="text-3xl font-semibold text-white">{value.toLocaleString("en-IN")}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
      {warning && (
        <p className="mt-3 flex items-center gap-1 text-xs text-amber-400">
          <AlertTriangle size={13} /> Check the dead-letter queue
        </p>
      )}
      {!warning && value === 0 && label === "Dead-letter messages" && (
        <p className="mt-3 flex items-center gap-1 text-xs text-emerald-400">
          <CheckCircle2 size={13} /> No dead-letter messages
        </p>
      )}
    </div>
  );
}
