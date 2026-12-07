
import { useState } from "react";
import {
  Activity,
  BatteryCharging,
  Plug,
  Radio,
  IndianRupee,
  Server,
  AlertTriangle,
} from "lucide-react";
import axios from "axios";
import Sidebar from "./components/layout/Sidebar";
import Header from "./components/layout/Header";
import StatCard from "./components/dashboard/StatCard";
import ServiceStatus from "./components/dashboard/ServiceStatus";
import InfrastructurePage from "./components/dashboard/InfrastructurePage";
import TelemetryPage from "./components/dashboard/TelemetryPage";

import { useMonitoring } from "./hooks/useMonitoring";
import { clearToken, hasToken, saveToken, api } from "./lib/api";


function Login({ onLogin }: { onLogin: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function generateDemoToken() {
    setLoading(true);
    setError("");

    try {
      const { data } = await api.post<{ token: string }>(
        "/auth/dev-token",
      );

      if (!data.token) {
        throw new Error("No token received from server.");
      }

      saveToken(data.token);
      onLogin();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.error || "Unable to generate demo token."
          : err instanceof Error
            ? err.message
            : "Unable to generate demo token.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-lg bg-cyan-400/10 p-3">
            <BatteryCharging className="text-cyan-400" size={26} />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-white">VoltMesh</h1>
            <p className="text-sm text-slate-400">
              Operations Dashboard
            </p>
          </div>
        </div>

        <h2 className="mb-2 text-lg font-semibold text-white">
          Welcome to VoltMesh
        </h2>

        <p className="mb-6 text-sm text-slate-400">
          Generate a temporary demo token to explore the monitoring dashboard.
        </p>

        {error && (
          <p className="mb-4 rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-400">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={generateDemoToken}
          disabled={loading}
          className="w-full rounded-lg bg-cyan-500 py-3 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Generating token..." : "Generate Demo Token"}
        </button>

        <p className="mt-5 text-xs leading-5 text-slate-500">
          Demo access uses the NETWORK_OPERATOR role.
          Tokens expire after 8 hours. Demo authentication
          is intended for local development only.
        </p>
      </div>
    </div>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [activePage, setActivePage] = useState("Overview");
  const { overview, health, queues, loading, error, refresh } =
    useMonitoring(true);

  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  if (loading && !overview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Loading VoltMesh monitoring data...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-950">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <main className="min-w-0 flex-1">
        <Header
          onRefresh={handleRefresh}
          onLogout={onLogout}
          refreshing={refreshing}
        />

        <div className="space-y-8 p-5 md:p-8">
          {error && (
            <div className="flex items-center gap-3 rounded-lg border border-red-900 bg-red-950/40 p-4 text-sm text-red-300">
              <AlertTriangle size={18} />
              {error}
            </div>
          )}

          {activePage === "Telemetry" ? (
            <TelemetryPage />
          ) : activePage === "Infrastructure" ? (
            <InfrastructurePage
              health={health}
              queues={queues}
              lastUpdated={overview?.generatedAt ?? health?.timestamp ?? null}
              error={error}
            />
          ) : activePage !== "Overview" ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-8">
              <h2 className="text-xl font-semibold text-white">
                {activePage}
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                This monitoring view will be implemented next.
              </p>
            </div>
          ) : (
            <>
              <section>
                <div className="mb-5">
                  <h2 className="text-xl font-semibold text-white">
                    Network Overview
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Current operational metrics across your network.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard
                    title="Stations Online"
                    value={`${overview?.stations.online ?? 0} / ${overview?.stations.total ?? 0}`}
                    subtitle={`${overview?.stations.offline ?? 0} offline`}
                    icon={Activity}
                    accent="text-emerald-400"
                  />

                  <StatCard
                    title="Active Sessions"
                    value={overview?.sessions.active ?? 0}
                    subtitle={`${overview?.sessions.paused ?? 0} paused`}
                    icon={BatteryCharging}
                  />

                  <StatCard
                    title="Energy Delivered"
                    value={`${Number(
                      overview?.sessions.total_energy_kwh ?? 0,
                    ).toLocaleString("en-IN")} kWh`}
                    subtitle="Total charging sessions"
                    icon={Plug}
                    accent="text-amber-400"
                  />

                  <StatCard
                    title="Invoiced Revenue"
                    value={`₹${Number(
                      overview?.billing.invoiced_amount ?? 0,
                    ).toLocaleString("en-IN")}`}
                    subtitle={`${overview?.billing.unpaid ?? 0} unpaid invoices`}
                    icon={IndianRupee}
                    accent="text-emerald-400"
                  />
                </div>
              </section>

              <section>
                <h2 className="mb-4 text-lg font-semibold text-white">
                  Charging Network
                </h2>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard
                    title="Total Connectors"
                    value={overview?.connectors.total ?? 0}
                    subtitle={`${overview?.connectors.available ?? 0} available`}
                    icon={Plug}
                  />

                  <StatCard
                    title="Occupied Connectors"
                    value={overview?.connectors.occupied ?? 0}
                    subtitle="Currently in use"
                    icon={BatteryCharging}
                  />

                  <StatCard
                    title="Telemetry Processed"
                    value={overview?.telemetry.processed ?? 0}
                    subtitle={`${overview?.telemetry.pending ?? 0} pending`}
                    icon={Radio}
                    accent="text-emerald-400"
                  />

                  <StatCard
                    title="Rejected Events"
                    value={overview?.telemetry.rejected ?? 0}
                    subtitle="Telemetry requiring attention"
                    icon={AlertTriangle}
                    accent="text-red-400"
                  />
                </div>
              </section>

              <section className="grid gap-6 xl:grid-cols-2">
                <div>
                  <h2 className="mb-4 text-lg font-semibold text-white">
                    Infrastructure Health
                  </h2>

                  <div className="space-y-3">
                    {health ? (
                      <>
                        <ServiceStatus
                          name="PostgreSQL"
                          status={health.services.database}
                        />
                        <ServiceStatus
                          name="Redis"
                          status={health.services.redis}
                        />
                        <ServiceStatus
                          name="RabbitMQ"
                          status={health.services.rabbitmq}
                        />
                      </>
                    ) : (
                      <p className="text-sm text-slate-500">
                        Health information unavailable.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <h2 className="mb-4 text-lg font-semibold text-white">
                    Message Queues
                  </h2>

                  <div className="space-y-3">
                    {queues.length ? (
                      queues.map((queue) => (
                        <div
                          key={queue.name}
                          className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-4"
                        >
                          <div>
                            <p className="text-sm font-medium text-white">
                              {queue.name}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {queue.consumers} consumers
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="text-xl font-semibold text-cyan-400">
                              {queue.messages}
                            </p>
                            <p className="text-xs text-slate-500">
                              Ready messages
                            </p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">
                        Queue information unavailable.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-center gap-2">
                  <Server size={18} className="text-cyan-400" />
                  <h2 className="font-semibold text-white">
                    Monitoring Information
                  </h2>
                </div>

                <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <p className="text-slate-400">
                    Completed sessions:{" "}
                    <span className="text-white">
                      {overview?.sessions.completed ?? 0}
                    </span>
                  </p>

                  <p className="text-slate-400">
                    Failed sessions:{" "}
                    <span className="text-white">
                      {overview?.sessions.failed ?? 0}
                    </span>
                  </p>

                  <p className="text-slate-400">
                    Paid invoices:{" "}
                    <span className="text-white">
                      {overview?.billing.paid ?? 0}
                    </span>
                  </p>

                  <p className="text-slate-400">
                    Faulted connectors:{" "}
                    <span className="text-white">
                      {overview?.connectors.faulted ?? 0}
                    </span>
                  </p>
                </div>

                <p className="mt-5 border-t border-slate-800 pt-4 text-xs text-slate-500">
                  Last updated:{" "}
                  {overview?.generatedAt
                    ? new Date(overview.generatedAt).toLocaleString()
                    : "Unavailable"}
                  {" · "}Automatic refresh every 15 seconds
                </p>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(hasToken());

  function logout() {
    clearToken();
    setAuthenticated(false);
  }

  return authenticated ? (
    <Dashboard onLogout={logout} />
  ) : (
    <Login onLogin={() => setAuthenticated(true)} />
  );
}
