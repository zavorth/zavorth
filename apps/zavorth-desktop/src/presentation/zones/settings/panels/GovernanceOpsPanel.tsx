import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconActivity,
  IconCheck,
  IconDatabaseExport,
  IconRefresh,
  IconShieldCheck,
  IconSparkles,
  IconStethoscope,
  IconTerminal2,
  IconX,
} from '@tabler/icons-react';
import { Badge, useTranslator } from '@zavorth/ui';
import {
  fetchApprovalsHistory,
  fetchCommandLanesSnapshot,
  fetchRuntimeLogsSnapshot,
  resolveApprovalDecision,
  runMaintenanceAction,
  type ApprovalHistoryEntry,
  type ApprovalRecordStatus,
  type CommandLaneSnapshot,
  type MaintenanceActionKind,
  type MaintenanceCheckResult,
  type RuntimeLogEntry,
  type RuntimeLogLevel,
} from '@/core/settings/GovernanceRuntimeService';

type OpsSubView = 'approvals' | 'logs' | 'maintenance';

export const GovernanceOpsPanel: React.FC = () => {
  const t = useTranslator();
  const [subView, setSubView] = useState<OpsSubView>('approvals');
  const [loading, setLoading] = useState(false);

  // Approvals state
  const [approvals, setApprovals] = useState<readonly ApprovalHistoryEntry[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalRecordStatus>('all');
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Logs & Lanes state
  const [logs, setLogs] = useState<readonly RuntimeLogEntry[]>([]);
  const [lanes, setLanes] = useState<readonly CommandLaneSnapshot[]>([]);
  const [levelFilter, setLevelFilter] = useState<'all' | RuntimeLogLevel>('all');
  const [paused, setPaused] = useState(false);

  // Maintenance state
  const [runningAction, setRunningAction] = useState<MaintenanceActionKind | null>(null);
  const [reports, setReports] = useState<readonly MaintenanceCheckResult[]>([]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nextApprovals, nextLogs, nextLanes] = await Promise.all([
        fetchApprovalsHistory(),
        paused ? Promise.resolve(logs) : fetchRuntimeLogsSnapshot(),
        fetchCommandLanesSnapshot(),
      ]);
      setApprovals(nextApprovals);
      if (!paused) setLogs(nextLogs);
      setLanes(nextLanes);
    } finally {
      setLoading(false);
    }
  }, [paused, logs]);

  useEffect(() => {
    void refreshAll();
  }, [subView]);

  const filteredApprovals = useMemo(() => {
    if (statusFilter === 'all') return approvals;
    return approvals.filter((item) => item.status === statusFilter);
  }, [approvals, statusFilter]);

  const filteredLogs = useMemo(() => {
    if (levelFilter === 'all') return logs;
    return logs.filter((entry) => entry.level === levelFilter);
  }, [logs, levelFilter]);

  const handleDecision = async (id: string, decision: 'approved' | 'denied'): Promise<void> => {
    setResolvingId(id);
    try {
      const ok = await resolveApprovalDecision(id, decision);
      if (ok) {
        setApprovals((prev) =>
          prev.map((item) => (item.id === id ? { ...item, status: decision } : item)),
        );
      }
    } finally {
      setResolvingId(null);
    }
  };

  const handleRunMaintenance = async (action: MaintenanceActionKind): Promise<void> => {
    setRunningAction(action);
    try {
      const result = await runMaintenanceAction(action);
      setReports((prev) => [result, ...prev.filter((r) => r.action !== action)].slice(0, 8));
    } finally {
      setRunningAction(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="governance-ops-panel">
      {/* Header + Segmented View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          className="inline-flex items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1"
        >
          {(
            [
              { id: 'approvals', label: t('settings.grants.tabTitle'), icon: IconShieldCheck },
              { id: 'logs', label: 'Logs & Lanes', icon: IconTerminal2 },
              { id: 'maintenance', label: 'Maintenance', icon: IconStethoscope },
            ] as const
          ).map((tab) => {
            const IconComp = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`governance-tab-${tab.id}`}
                onClick={() => setSubView(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
                    : 'text-zv-muted hover:text-zv-primary border border-transparent'
                }`}
              >
                <IconComp size={13} stroke={1.75} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={loading}
          data-testid="governance-refresh-btn"
          className="inline-flex items-center gap-1.5 rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-3 py-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
        >
          <IconRefresh size={13} className={loading ? 'animate-spin' : ''} />
          <span>{t('settings.host.backup.refresh')}</span>
        </button>
      </div>

      {/* Approvals History View */}
      {subView === 'approvals' && (
        <div
          className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3"
          data-testid="governance-approvals-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-[13px] font-medium text-zv-primary">
                Approval Audit Trail
              </h4>
              <p className="text-[12px] text-zv-muted mt-0.5">
                Inspect pending and resolved tool execution approvals from the Gateway.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-zv-sunken/70 p-0.5 border border-zv-line/50">
              {(['all', 'pending', 'approved', 'denied'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setStatusFilter(filter)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                    statusFilter === filter
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {filteredApprovals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zv-line/60 bg-zv-sunken/30 px-4 py-6 text-center text-[12px] text-zv-muted">
              No approval records match the current filter.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredApprovals.map((entry) => (
                <div
                  key={entry.id}
                  data-testid={`approval-row-${entry.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zv-line/50 bg-zv-sunken/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12px] font-medium text-zv-primary truncate">
                        {entry.toolName}
                      </span>
                      <Badge
                        tone={
                          entry.status === 'approved'
                            ? 'success'
                            : entry.status === 'denied'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {entry.status}
                      </Badge>
                      <Badge tone={entry.risk === 'high' ? 'danger' : 'neutral'}>
                        {entry.risk}
                      </Badge>
                    </div>
                    <p className="text-[11.5px] text-zv-muted truncate">{entry.summary}</p>
                  </div>

                  {entry.status === 'pending' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={resolvingId === entry.id}
                        onClick={() => void handleDecision(entry.id, 'approved')}
                        data-testid={`approval-approve-${entry.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-zv-accent-solid px-2.5 py-1 text-[11px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer disabled:opacity-50"
                      >
                        <IconCheck size={12} />
                        <span>{t('action.approve')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={resolvingId === entry.id}
                        onClick={() => void handleDecision(entry.id, 'denied')}
                        data-testid={`approval-deny-${entry.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-zv-line px-2.5 py-1 text-[11px] font-medium text-zv-secondary hover:text-zv-danger cursor-pointer disabled:opacity-50"
                      >
                        <IconX size={12} />
                        <span>{t('action.deny')}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Live Logs & Command Lanes View */}
      {subView === 'logs' && (
        <div className="space-y-3" data-testid="governance-logs-section">
          <div className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconActivity size={14} className="text-zv-accent" />
                <h4 className="text-[13px] font-medium text-zv-primary">Command Lanes</h4>
              </div>
              <span className="text-[11px] text-zv-muted">{lanes.length} active lanes</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {lanes.map((lane) => (
                <div
                  key={lane.laneId}
                  className="rounded-xl border border-zv-line/50 bg-zv-sunken/50 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-zv-primary truncate">
                      {lane.label}
                    </span>
                    <Badge
                      tone={
                        lane.status === 'saturated'
                          ? 'danger'
                          : lane.status === 'busy'
                            ? 'warning'
                            : 'success'
                      }
                    >
                      {lane.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-zv-muted">
                    <span>Active: {lane.activeCount}/{lane.concurrencyLimit}</span>
                    <span>Queue: {lane.queuedCount}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[13px] font-medium text-zv-primary">Runtime Log Stream</h4>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg bg-zv-sunken/70 p-0.5 border border-zv-line/50">
                  {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLevelFilter(lvl)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium uppercase cursor-pointer ${
                        levelFilter === lvl
                          ? 'bg-zv-raised text-zv-primary'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="rounded-full border border-zv-line/70 px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary cursor-pointer"
                >
                  {paused ? 'Resume' : 'Pause'}
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-xl border border-zv-line/50 bg-zv-canvas/80 p-2.5 font-mono text-[11.5px] space-y-1.5">
              {filteredLogs.length === 0 ? (
                <div className="py-4 text-center text-zv-muted">No log entries captured.</div>
              ) : (
                filteredLogs.map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
                    <span className="text-zv-muted shrink-0">
                      {entry.timestamp.slice(11, 19)}
                    </span>
                    <span
                      className={`uppercase font-semibold shrink-0 ${
                        entry.level === 'error'
                          ? 'text-zv-danger'
                          : entry.level === 'warn'
                            ? 'text-zv-warning'
                            : 'text-zv-accent'
                      }`}
                    >
                      [{entry.level}]
                    </span>
                    <span className="text-zv-muted shrink-0">{entry.source}:</span>
                    <span className="text-zv-primary break-words">{entry.message}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Maintenance Runner View */}
      {subView === 'maintenance' && (
        <div
          className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-4"
          data-testid="governance-maintenance-section"
        >
          <div>
            <h4 className="text-[13px] font-medium text-zv-primary">
              Maintenance & Diagnostics Runner
            </h4>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Execute live diagnostics, security audits, database snapshots, and memory curation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                {
                  kind: 'doctor',
                  title: 'Runtime Doctor',
                  desc: 'Verify Gateway link, terminal pool, and DB integrity.',
                  icon: IconStethoscope,
                },
                {
                  kind: 'security-audit',
                  title: 'Security Audit',
                  desc: 'Inspect paired devices, pending requests, and guardrails.',
                  icon: IconShieldCheck,
                },
                {
                  kind: 'backup',
                  title: 'Create DB Snapshot',
                  desc: 'Trigger an immediate operational SQLite backup.',
                  icon: IconDatabaseExport,
                },
                {
                  kind: 'curator',
                  title: 'Memory & Policy Curator',
                  desc: 'Sweep approval records and verify tiered memory policies.',
                  icon: IconSparkles,
                },
              ] as const
            ).map((item) => {
              const IconComp = item.icon;
              const isRunning = runningAction === item.kind;
              return (
                <button
                  key={item.kind}
                  type="button"
                  disabled={runningAction !== null}
                  onClick={() => void handleRunMaintenance(item.kind)}
                  data-testid={`maintenance-run-${item.kind}`}
                  className="flex items-start gap-3 rounded-xl border border-zv-line/60 bg-zv-sunken/50 hover:bg-zv-hover/70 p-3 text-left transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-zv-accent-soft text-zv-accent">
                    <IconComp size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-zv-primary">
                      {isRunning ? `${item.title}…` : item.title}
                    </div>
                    <div className="text-[11.5px] text-zv-muted mt-0.5 leading-snug">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {reports.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-zv-line/50" data-testid="maintenance-reports">
              {reports.map((report) => (
                <div
                  key={`${report.action}-${report.executedAt}`}
                  className="rounded-xl border border-zv-line/50 bg-zv-canvas/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          report.status === 'ok'
                            ? 'success'
                            : report.status === 'warn'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {report.status}
                      </Badge>
                      <span className="text-[12px] font-medium text-zv-primary">
                        {report.summary}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] text-zv-muted">
                      {report.executedAt.slice(11, 19)}
                    </span>
                  </div>
                  <ul className="list-disc ps-4 space-y-0.5 text-[11.5px] text-zv-muted">
                    {report.details.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
