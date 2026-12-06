import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { IncidentSummary, ServiceItem } from '../types/sentinel';

export function IncidentsPage() {
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [severity, setSeverity] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);

  const [newSvc, setNewSvc] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSev, setNewSev] = useState<'Warning' | 'Critical'>('Warning');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status !== 'All') params.set('status', status);
    if (severity !== 'All') params.set('severity', severity);

    const [incRes, svcRes] = await Promise.all([
      apiRequest<{ incidents: IncidentSummary[] }>(`/incidents?${params.toString()}`),
      apiRequest<{ services: ServiceItem[] }>('/services')
    ]);
    setIncidents(incRes.incidents);
    setServices(svcRes.services);
    if (!newSvc && svcRes.services.length > 0) setNewSvc(svcRes.services[0].id);
  }, [search, status, severity, newSvc]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/incidents', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: newSvc,
          title: newTitle,
          description: newDesc,
          severity: newSev
        })
      });
      setModalOpen(false);
      setNewTitle('');
      setNewDesc('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Autonomous Incident Response</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-[#A3A3A3]">
            Prioritized operational incidents with AI diagnosis and human-approved remediation workflows.
          </p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="sentinel-btn-primary">
          <Plus className="h-4 w-4" />
          Report Incident
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search incident code, title, or affected service..."
            className="sentinel-input pl-9"
          />
        </div>
        <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="sentinel-input sm:w-40">
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="Warning">Warning</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="sentinel-input sm:w-44">
          <option value="All">All Statuses</option>
          <option value="Investigating">Investigating</option>
          <option value="Awaiting Approval">Awaiting Approval</option>
          <option value="Recovered">Recovered</option>
          <option value="Failed">Failed</option>
        </select>
      </div>

      <div className="space-y-3">
        {incidents.length === 0 ? (
          <div className="sentinel-card p-10 text-center text-sm text-neutral-500">
            No incidents found. Trigger a controlled failure in Recovery Center to watch autonomous response.
          </div>
        ) : (
          incidents.map((inc) => (
            <div key={inc.id} className="sentinel-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">
                    {inc.incidentCode}
                  </span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-800">
                    {inc.priority}
                  </span>
                  <StatusBadge status={inc.severity} />
                  <StatusBadge status={inc.status} />
                  {inc.isDemo && (
                    <span className="text-[11px] font-mono text-neutral-500">[Simulated Demo]</span>
                  )}
                </div>
                <h2 className="text-base font-semibold truncate">{inc.title}</h2>
                <p className="text-xs text-neutral-600 dark:text-[#A3A3A3]">{inc.description}</p>
                <div className="text-[11px] font-mono text-neutral-500">
                  Service: {inc.serviceName} • Stage {inc.workflowStep}/10 • Started{' '}
                  {new Date(inc.startedAt).toLocaleString()}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link to={`/rca?incident=${inc.id}`} className="sentinel-btn-secondary text-xs">
                  View RCA
                </Link>
                <Link to={`/recovery?incident=${inc.id}`} className="sentinel-btn-primary text-xs">
                  Open Workflow
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreate} className="sentinel-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Create Operational Incident</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Affected Service</label>
              <select value={newSvc} onChange={(e) => setNewSvc(e.target.value)} className="sentinel-input">
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Severity</label>
              <select
                value={newSev}
                onChange={(e) => setNewSev(e.target.value as 'Warning' | 'Critical')}
                className="sentinel-input"
              >
                <option value="Warning">Warning (P2)</option>
                <option value="Critical">Critical (P1)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Incident Title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
                minLength={4}
                placeholder="e.g. Elevated error rate on Edge Gateway"
                className="sentinel-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description / Observed Symptoms</label>
              <textarea
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                required
                minLength={6}
                rows={3}
                placeholder="Describe observed operational impact..."
                className="sentinel-input"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="sentinel-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="sentinel-btn-primary">
                {submitting ? 'Creating...' : 'Create Incident'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
