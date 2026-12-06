import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Download, Eye, FileText, Search, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { IncidentDetail, IncidentSummary } from '../types/sentinel';

export function IncidentHistoryPage() {
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('All');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<IncidentDetail | null>(null);

  const loadHistory = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (severity !== 'All') params.set('severity', severity);
    const res = await apiRequest<{ incidents: IncidentSummary[] }>(`/incidents?${params.toString()}`);
    setIncidents(res.incidents);
  }, [search, severity]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const sorted = useMemo(() => {
    return [...incidents].sort((a, b) => {
      const diff = new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime();
      return sortAsc ? diff : -diff;
    });
  }, [incidents, sortAsc]);

  const handleExportCsv = async () => {
    const csv = await apiRequest<string>('/incidents/export/csv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sentinel-incident-history.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16);
    doc.text('PROJECT SENTINEL — Incident & Recovery History Report', 14, 18);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString()} | Records: ${sorted.length}`, 14, 25);

    let y = 35;
    doc.setFont('helvetica', 'bold');
    doc.text('Incident ID', 14, y);
    doc.text('Severity', 50, y);
    doc.text('Service', 78, y);
    doc.text('Status', 135, y);
    doc.text('Root Cause', 170, y);
    doc.text('Duration', 260, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    for (const row of sorted.slice(0, 24)) {
      if (y > 190) {
        doc.addPage();
        y = 20;
      }
      doc.text(row.incidentCode, 14, y);
      doc.text(row.severity, 50, y);
      doc.text(row.serviceName.slice(0, 26), 78, y);
      doc.text(row.status, 135, y);
      doc.text((row.rootCause || 'Pending RCA').slice(0, 48), 170, y);
      doc.text(row.resolutionDurationSec ? `${row.resolutionDurationSec}s` : '-', 260, y);
      y += 7;
    }

    doc.save('sentinel-incident-history.pdf');
  };

  const openDetail = async (id: string) => {
    const d = await apiRequest<IncidentDetail>(`/incidents/${id}`);
    setSelectedDetail(d);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Incident History</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-[#A3A3A3]">
            Complete historical registry of incidents, root causes, remediation actions, and verification outcomes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleExportCsv} className="sentinel-btn-secondary text-xs">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button type="button" onClick={handleExportPdf} className="sentinel-btn-primary text-xs">
            <FileText className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search incident ID, service, or root cause..."
            className="sentinel-input pl-9"
          />
        </div>
        <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="sentinel-input sm:w-40">
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="Warning">Warning</option>
        </select>
        <button
          type="button"
          onClick={() => setSortAsc((s) => !s)}
          className="sentinel-btn-secondary text-xs"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          Date: {sortAsc ? 'Oldest' : 'Newest'}
        </button>
      </div>

      <div className="sentinel-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 font-mono uppercase text-neutral-500">
              <th className="px-4 py-3">Incident ID</th>
              <th className="px-4 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">Affected Service</th>
              <th className="px-4 py-3">Root Cause</th>
              <th className="px-4 py-3">Recovery Action</th>
              <th className="px-4 py-3">Result</th>
              <th className="px-4 py-3">Duration</th>
              <th className="px-4 py-3 text-right">View</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-neutral-500">
                  No historical incidents found.
                </td>
              </tr>
            ) : (
              sorted.map((inc) => (
                <tr key={inc.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
                  <td className="px-4 py-3 font-mono font-semibold whitespace-nowrap">{inc.incidentCode}</td>
                  <td className="px-4 py-3 font-mono whitespace-nowrap">
                    {new Date(inc.startedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={inc.severity} />
                  </td>
                  <td className="px-4 py-3 font-medium">{inc.serviceName}</td>
                  <td className="px-4 py-3 max-w-xs truncate text-neutral-600 dark:text-[#A3A3A3]">
                    {inc.rootCause || 'Pending analysis'}
                  </td>
                  <td className="px-4 py-3 max-w-xs truncate">
                    {inc.recoveryActionTitle || 'Awaiting plan'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={inc.verificationResult || inc.status} />
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    {inc.resolutionDurationSec ? `${inc.resolutionDurationSec}s` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openDetail(inc.id)}
                      className="sentinel-btn-secondary py-1 px-2 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="sentinel-card w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold">
                    {selectedDetail.incident.incidentCode}
                  </span>
                  <StatusBadge status={selectedDetail.incident.status} />
                </div>
                <h2 className="mt-1 text-base font-semibold">{selectedDetail.incident.title}</h2>
              </div>
              <button type="button" onClick={() => setSelectedDetail(null)} aria-label="Close detail">
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-600 dark:text-[#A3A3A3]">
              {selectedDetail.incident.description}
            </p>

            {selectedDetail.rca && (
              <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3 text-xs space-y-1">
                <div className="font-mono uppercase text-neutral-500">Root Cause</div>
                <div className="font-semibold">{selectedDetail.rca.rootCause}</div>
                <div className="text-neutral-600 dark:text-[#A3A3A3]">
                  {selectedDetail.rca.aiExplanation}
                </div>
              </div>
            )}

            {selectedDetail.verifications[0] && (
              <div className="rounded border border-[#E5E5E5] dark:border-neutral-800 p-3 text-xs space-y-1">
                <div className="font-mono uppercase text-neutral-500">Verification Summary</div>
                <div>{selectedDetail.verifications[0].notes}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
