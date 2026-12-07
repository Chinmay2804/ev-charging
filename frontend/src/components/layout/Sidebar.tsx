
import {
  LayoutDashboard,
  MapPin,
  Activity,
  Radio,
  CreditCard,
  Server,
  Zap,
} from "lucide-react";

interface SidebarProps {
  activePage: string;
  onNavigate: (page: string) => void;
}

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Stations", icon: MapPin },
  { name: "Sessions", icon: Activity },
  { name: "Telemetry", icon: Radio },
  { name: "Billing", icon: CreditCard },
  { name: "Infrastructure", icon: Server },
];

export default function Sidebar({
  activePage,
  onNavigate,
}: SidebarProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950">
      <div className="flex h-20 items-center gap-3 border-b border-slate-800 px-6">
        <div className="rounded-lg bg-cyan-400/10 p-2">
          <Zap className="text-cyan-400" size={23} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-white">VoltMesh</h1>
          <p className="text-xs text-slate-500">Operations Center</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-4">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-600">
          Workspace
        </p>

        {navigation.map(({ name, icon: Icon }) => (
          <button
            key={name}
            onClick={() => onNavigate(name)}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm transition ${
              activePage === name
                ? "bg-cyan-400/10 text-cyan-400"
                : "text-slate-400 hover:bg-slate-900 hover:text-white"
            }`}
          >
            <Icon size={18} />
            {name}
          </button>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <p className="text-xs text-slate-600">VoltMesh Platform</p>
        <p className="mt-1 text-xs text-slate-500">Admin Console · v1.0</p>
      </div>
    </aside>
  );
}
