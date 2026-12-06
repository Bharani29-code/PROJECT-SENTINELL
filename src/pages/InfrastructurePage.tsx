import { useEffect, useState } from 'react';
import { Cpu, HardDrive, Network, RefreshCw, Terminal } from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardOverview } from '../types/sentinel';

export function InfrastructurePage() {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardOverview>('/monitoring/overview?rangeMinutes=120');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return <div className="sentinel-card h-64 animate-pulse" />;
  }
  if (!data) return null;

  const filteredLogs = data.recentLogs.filter((l) => logFilter === 'ALL' || l.level === logFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Infrastructure Monitoring</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-[#A3A3A3]">
            Compute nodes, disk/network I/O, operational events, and live application log streams.
          </p>
        </div>
        <button type="button" onClick={load} className="sentinel-btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Nodes
        </button>
      </div>

      {/* Node Telemetry Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {data.services.map((svc) => (
          <div key={svc.id} className="sentinel-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{svc.name}</div>
                <div className="text-[11px] font-mono text-neutral-500">
                  {svc.region} • {svc.instanceCount} replicas
                </div>
              </div>
              <StatusBadge status={svc.status} />
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="flex items-center gap-1 text-neutral-500">
                    <Cpu className="h-3 w-3" /> CPU
                  </span>
                  <span className="font-mono tabular-nums">{svc.cpuUsage.toFixed(1)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      svc.cpuUsage >= 85
                        ? 'bg-[#DC2626]'
                        : svc.cpuUsage >= 68
                        ? 'bg-[#D97706]'
                        : 'bg-neutral-900 dark:bg-white'
                    }`}
                    style={{ width: `${Math.min(100, svc.cpuUsage)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="flex items-center gap-1 text-neutral-500">
                    <HardDrive className="h-3 w-3" /> Memory / Disk
                  </span>
                  <span className="font-mono tabular-nums">
                    {svc.memoryUsage.toFixed(0)}% / {svc.diskUsage.toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      svc.memoryUsage >= 88 ? 'bg-[#DC2626]' : 'bg-neutral-500 dark:bg-neutral-400'
                    }`}
                    style={{ width: `${Math.min(100, svc.memoryUsage)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-neutral-500">
                <span className="flex items-center gap-1">
                  <Network className="h-3 w-3" /> {svc.networkInMbps.toFixed(0)}/{svc.networkOutMbps.toFixed(0)} Mbps
                </span>
                <span>{svc.responseTimeMs.toFixed(1)} ms</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Application Logs & Operational Events */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="sentinel-card p-5 lg:col-span-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-neutral-500" />
              <h2 className="text-sm font-semibold">Application &amp; Infrastructure Logs</h2>
            </div>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLogFilter(lvl)}
                  className={`rounded px-2.5 py-1 text-xs font-mono ${
                    logFilter === lvl
                      ? 'bg-[#080808] text-white dark:bg-white dark:text-[#080808]'
                      : 'border border-[#E5E5E5] dark:border-neutral-800 text-neutral-600 dark:text-[#A3A3A3]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] divide-y divide-[#E5E5E5] dark:divide-neutral-800 max-h-96 overflow-y-auto font-mono text-xs">
            {filteredLogs.length === 0 ? (
              <div className="p-6 text-center text-neutral-500">No logs matching selected level.</div>
            ) : (
              filteredLogs.map((l) => (
                <div key={l.id} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-[11px] text-neutral-400 shrink-0">
                    {new Date(l.recordedAt).toLocaleTimeString()}
                  </span>
                  <span
                    className={`inline-block w-14 text-center rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${
                      l.level === 'ERROR'
                        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                        : l.level === 'WARN'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {l.level}
                  </span>
                  <span className="text-neutral-500 shrink-0">[{l.serviceName}]</span>
                  <span className="text-neutral-900 dark:text-neutral-100 break-words">{l.message}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="sentinel-card p-5 lg:col-span-4">
          <h2 className="text-sm font-semibold mb-4">Operational Events</h2>
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {data.recentTimeline.map((evt) => (
              <div key={evt.id} className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold">{evt.action}</span>
                  <span className="text-[10px] font-mono text-neutral-400">
                    {new Date(evt.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div className="mt-1 text-xs text-neutral-600 dark:text-[#A3A3A3]">
                  {evt.actor} • {evt.resourceType}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
