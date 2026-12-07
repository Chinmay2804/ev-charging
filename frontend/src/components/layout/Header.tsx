
import { RefreshCw, LogOut } from "lucide-react";

interface HeaderProps {
  onRefresh: () => void;
  onLogout: () => void;
  refreshing: boolean;
}

export default function Header({
  onRefresh,
  onLogout,
  refreshing,
}: HeaderProps) {
  return (
    <header className="flex min-h-20 items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 md:px-8">
      <div>
        <h2 className="text-lg font-semibold text-white">
          Operations Overview
        </h2>
        <p className="text-xs text-slate-500">
          Monitor your EV charging network
        </p>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw
            size={15}
            className={refreshing ? "animate-spin" : ""}
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        <button
          onClick={onLogout}
          className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
        >
          <LogOut size={15} />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
