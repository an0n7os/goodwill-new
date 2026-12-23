'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Mail, RefreshCw, Search } from 'lucide-react';
import { toast } from '@/components/admin/Toaster';
import { getSystemLogs, resolveSiteError } from '@/lib/websiteActions';

type AuditLogRow = {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entityId: string;
  details: string;
  createdAt: Date | string;
};

type SiteErrorRow = {
  id: string;
  digest: string;
  area: string;
  resolved: boolean;
  createdAt: Date | string;
};

type NotificationLogRow = {
  id: string;
  recipient: string;
  subject: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: Date | string | null;
  createdAt: Date | string;
};

type TabKey = 'audit' | 'errors' | 'notifications';

function formatTime(value: Date | string) {
  const date = new Date(value);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDetails(raw: string) {
  if (!raw) return '—';
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      return Object.entries(parsed)
        .slice(0, 4)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ');
    }
    return String(parsed);
  } catch {
    return raw;
  }
}

export default function LogsPanel({
  initialAuditLogs,
  initialErrors,
  initialNotifications,
}: {
  initialAuditLogs: AuditLogRow[];
  initialErrors: SiteErrorRow[];
  initialNotifications: NotificationLogRow[];
}) {
  const [tab, setTab] = useState<TabKey>('audit');
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>(initialAuditLogs);
  const [errors, setErrors] = useState<SiteErrorRow[]>(initialErrors);
  const [notifications, setNotifications] = useState<NotificationLogRow[]>(initialNotifications);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const refreshLogs = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await getSystemLogs();
      if (res.success) {
        setAuditLogs(res.auditLogs);
        setErrors(res.errors);
        setNotifications(res.notifications);
        setLastUpdated(new Date());
      }
    } catch {
      if (!silent) toast.error('Could not refresh logs.');
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  // Automatically poll for new logs every 10 seconds while enabled and tab is visible
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void refreshLogs(true);
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, refreshLogs]);

  const handleResolveError = async (id: string) => {
    setResolvingId(id);
    try {
      const r = await resolveSiteError(id);
      if (!r.success) return toast.error(r.error || 'Could not update error.');
      setErrors((prev) => prev.map((e) => (e.id === id ? { ...e, resolved: true } : e)));
      toast.success('Error marked as reviewed.');
    } catch {
      toast.error('Could not update error.');
    } finally {
      setResolvingId(null);
    }
  };

  const q = query.trim().toLowerCase();

  const filteredAudit = useMemo(
    () =>
      auditLogs.filter(
        (row) =>
          !q ||
          row.action.toLowerCase().includes(q) ||
          row.actorName.toLowerCase().includes(q) ||
          row.entityId.toLowerCase().includes(q) ||
          row.details.toLowerCase().includes(q)
      ),
    [auditLogs, q]
  );

  const filteredErrors = useMemo(
    () =>
      errors.filter(
        (row) =>
          !q ||
          row.area.toLowerCase().includes(q) ||
          row.digest.toLowerCase().includes(q) ||
          (row.resolved ? 'reviewed' : 'needs review').includes(q)
      ),
    [errors, q]
  );

  const filteredNotifications = useMemo(
    () =>
      notifications.filter(
        (row) =>
          !q ||
          row.subject.toLowerCase().includes(q) ||
          row.recipient.toLowerCase().includes(q) ||
          row.status.toLowerCase().includes(q) ||
          (row.lastError || '').toLowerCase().includes(q)
      ),
    [notifications, q]
  );

  const openErrorCount = errors.filter((e) => !e.resolved).length;

  return (
    <section className="adm-card p-5 min-w-0 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink text-base flex items-center gap-2">
            <Activity size={17} className="text-gold-dark" />
            System &amp; activity logs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live admin actions, website errors and email alerts. Last synced{' '}
            <span className="font-mono text-slate-700">
              {lastUpdated.toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-paper text-slate-600 border-ink/10 hover:bg-slate-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            {autoRefresh ? 'Auto-refresh ON (10s)' : 'Auto-refresh OFF'}
          </button>

          <button
            type="button"
            onClick={() => void refreshLogs(false)}
            disabled={refreshing}
            className="adm-btn-ghost py-1.5 px-3 text-xs"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs + search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              tab === 'audit'
                ? 'bg-ink text-white border-ink'
                : 'bg-white text-slate-600 border-ink/10 hover:bg-paper'
            }`}
          >
            <Activity size={13} />
            Activity ({auditLogs.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('errors')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              tab === 'errors'
                ? 'bg-ink text-white border-ink'
                : 'bg-white text-slate-600 border-ink/10 hover:bg-paper'
            }`}
          >
            <AlertTriangle size={13} />
            Website errors ({openErrorCount} open)
          </button>

          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              tab === 'notifications'
                ? 'bg-ink text-white border-ink'
                : 'bg-white text-slate-600 border-ink/10 hover:bg-paper'
            }`}
          >
            <Mail size={13} />
            Emails &amp; alerts ({notifications.length})
          </button>
        </div>

        <div className="relative w-full md:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter logs…"
            className="adm-input w-full pl-8 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
          {!filteredAudit.length ? (
            <p className="p-6 text-sm text-slate-500 text-center">No activity logs recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-paper/80 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-3.5 font-semibold">Time</th>
                  <th className="py-2.5 px-3.5 font-semibold">Action</th>
                  <th className="py-2.5 px-3.5 font-semibold">By</th>
                  <th className="py-2.5 px-3.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06] bg-white">
                {filteredAudit.map((row) => (
                  <tr key={row.id} className="hover:bg-paper/40 transition-colors">
                    <td className="py-2.5 px-3.5 font-mono text-slate-500 whitespace-nowrap">
                      {formatTime(row.createdAt)}
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded-full bg-gold/15 text-gold-dark font-semibold">
                        {row.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-ink whitespace-nowrap">
                      {row.actorName || 'System'}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 max-w-md truncate" title={row.details}>
                      <span className="font-mono text-[11px] text-slate-400 mr-1.5">#{row.entityId.slice(0, 10)}</span>
                      {formatDetails(row.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'errors' && (
        <div className="divide-y divide-ink/[0.06] rounded-xl border border-ink/[0.08] bg-white">
          {!filteredErrors.length ? (
            <div className="p-6 text-sm text-emerald-700 flex items-center justify-center gap-2">
              <CheckCircle2 size={16} />
              No website errors recorded.
            </div>
          ) : (
            filteredErrors.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{e.area}</span>
                    <span className="font-mono text-slate-500 bg-paper px-1.5 py-0.5 rounded">{e.digest}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold text-[11px] ${
                        e.resolved
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {e.resolved ? 'Reviewed' : 'Needs review'}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400">{formatTime(e.createdAt)}</p>
                </div>
                {!e.resolved && (
                  <button
                    type="button"
                    disabled={resolvingId === e.id}
                    onClick={() => void handleResolveError(e.id)}
                    className="adm-btn-ghost py-1 px-3 text-xs"
                  >
                    {resolvingId === e.id ? 'Saving…' : 'Mark reviewed'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
          {!filteredNotifications.length ? (
            <p className="p-6 text-sm text-slate-500 text-center">No email or alert logs yet.</p>
          ) : (
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-paper/80 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-3.5 font-semibold">Time</th>
                  <th className="py-2.5 px-3.5 font-semibold">Subject</th>
                  <th className="py-2.5 px-3.5 font-semibold">Recipient</th>
                  <th className="py-2.5 px-3.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06] bg-white">
                {filteredNotifications.map((n) => (
                  <tr key={n.id} className="hover:bg-paper/40 transition-colors">
                    <td className="py-2.5 px-3.5 font-mono text-slate-500 whitespace-nowrap">
                      {formatTime(n.createdAt)}
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-ink">
                      {n.subject}
                      {n.lastError && <p className="text-[11px] text-rose-600 mt-0.5">{n.lastError}</p>}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 whitespace-nowrap">{n.recipient}</td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full font-semibold capitalize ${
                          n.status === 'sent'
                            ? 'bg-emerald-50 text-emerald-700'
                            : n.status === 'failed'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {n.status} ({n.attempts})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
