
import { CheckCircle2, XCircle, AlertCircle } from "lucide-react";

interface ServiceStatusProps {
  name: string;
  status: string;
}

export default function ServiceStatus({
  name,
  status,
}: ServiceStatusProps) {
  const healthy = status === "healthy";

  return (
    <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-4">
      <div className="flex items-center gap-3">
        {healthy ? (
          <CheckCircle2 className="text-emerald-400" size={20} />
        ) : (
          status === "unknown" ? (
            <AlertCircle className="text-amber-400" size={20} />
          ) : (
            <XCircle className="text-red-400" size={20} />
          )
        )}

        <span className="font-medium text-slate-200">{name}</span>
      </div>

      <span
        className={`text-xs font-semibold uppercase ${
          healthy ? "text-emerald-400" : "text-red-400"
        }`}
      >
        {status}
      </span>
    </div>
  );
}
