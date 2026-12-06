import { useCallback, useEffect, useState } from 'react';
import { Activity, Radar, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { AnomalyItem } from '../types/sentinel';

export function AnomaliesPage() {
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('All');
  const [status, setStatus] = useState('All');
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const loadAnomalies = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (severity !== 'All') params.set('severity', severity);
    if (status !== 'All') params.set('status', status);
    const res = await apiRequest<{ anomalies: AnomalyItem[] }>(`/anomalies?${params.toString()}`);
    setAnomalies(res.anomalies);
  }, [search, severity, status]);

  useEffect(() => {
    loadAnomalies();
  }, [loadAnomalies]);

  const handleScan = async () => {
    setScanning(true);
    setScanNotice(null);
    try {
      const res = await apiRequest<{ count: number }>('/anomalies/scan', { method: 'POST' });
      setScanNotice(
        res.count > 0
          ? `Statistical scan detected ${res.count} new metric deviation(s).`
          : 'Statistical Z-score scan complete: no new threshold breaches detected.'
      );
      await loadAnomalies();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Anomaly Detection</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-[#A3A3A3]">
            Rolling Z-score statistical deviation analysis paired with SLA threshold correlation.
          </p>
        </div>
        <button type="button" onClick={handleScan} disabled={scanning} className="sentinel-btn-primary">
          <Radar className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning Telemetry...' : 'Run Statistical Scan'}
        </button>
      </div>

      {scanNotice && (
        <div className="sentinel-card px-4 py-3 text-xs font-medium text-neutral-700 dark:text-neutral-200">
          {scanNotice}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search anomaly ID, service, or description..."
            className="sentinel-input pl-9"
          />
        </div>
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="sentinel-input sm:w-40"
        >
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="Warning">Warning</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="sentinel-input sm:w-40"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Resolved">Resolved</option>
        </select>
      </div>

      <div className="space-y-4">
        {anomalies.length === 0 ? (
          <div className="sentinel-card p-10 text-center text-sm text-neutral-500">
            No anomalies match your current filter criteria.
          </div>
        ) : (
          anomalies.map((anm) => (
            <div key={anm.id} className="sentinel-card p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">
                      {anm.anomalyCode}
                    </span>
                    <StatusBadge status={anm.severity} />
                    <StatusBadge status={anm.status} />
                    <span className="text-xs font-mono text-neutral-500">{anm.serviceName}</span>
                  </div>
                  <h2 className="text-base font-semibold">{anm.title}</h2>
                </div>
                <div className="text-xs font-mono text-neutral-500">
                  Detected: {new Date(anm.detectedAt).toLocaleString()}
                </div>
              </div>

              <p className="text-sm text-neutral-600 dark:text-[#A3A3A3]">{anm.description}</p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3">
                  <div className="text-neutral-500">Baseline Mean</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {anm.baselineValue}
                  </div>
                </div>
                <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3">
                  <div className="text-neutral-500">Observed Value</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {anm.observedValue}
                  </div>
                </div>
                <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3">
                  <div className="text-neutral-500">Z-Score Deviation</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {anm.zScore}σ
                  </div>
                </div>
                <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3">
                  <div className="text-neutral-500">Confidence Score</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {Math.round(anm.confidenceScore * 100)}%
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 text-xs">
                <div className="flex items-start gap-2 text-neutral-700 dark:text-neutral-300">
                  <Activity className="h-4 w-4 shrink-0 text-neutral-500 mt-0.5" />
                  <span>
                    <strong>Suggested Investigation:</strong> {anm.suggestedInvestigation}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-neutral-500 shrink-0">
                  CPU {anm.supportingMetrics.cpu_usage ?? '-'}% • Mem{' '}
                  {anm.supportingMetrics.memory_usage ?? '-'}% • RT{' '}
                  {anm.supportingMetrics.response_time_ms ?? '-'}ms
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
