import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconCloud,
  IconCpu,
  IconDeviceDesktop,
  IconLayersSubtract,
  IconPlus,
  IconRefresh,
  IconServer,
  IconTerminal2,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  gatewayEndpointsRegistryStore,
  gatewayStatusStore,
  loadGatewayEndpointsRegistry,
  loadProfilesRegistry,
  probeGatewayEndpoint,
  profilesRegistryStore,
  registerProfile,
  switchActiveProfile,
  upsertGatewayProfile,
} from '@/core/shell/LayoutBus';
import {
  fetchPoolLimits,
  fetchTerminalBackends,
  savePoolLimits,
} from '@/core/settings/DomainRuntimeConsumers';
import type {
  PoolLimitsConfig,
  TerminalBackendsHostResponse,
} from '../../../../../electron/bridge/IpcContracts.js';
import { CloudTransferSection } from './CloudTransferSection';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

type MachineKind = 'local' | 'remote' | 'ssh' | 'cloud';
type NodeApprovalPolicy = 'strict' | 'balanced' | 'autonomous';

interface WorkerSnapshotRecord {
  readonly id: string;
  readonly name: string;
  readonly baseRuntime: string;
  readonly createdAt: string;
}

const NODE_POLICY_KEY = 'zavorth.nodes.approvalPolicy.v1';
const WORKER_SNAPSHOTS_KEY = 'zavorth.cloud.workerSnapshots.v1';

function readNodePolicies(): Readonly<Record<string, NodeApprovalPolicy>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(NODE_POLICY_KEY);
    return raw ? (JSON.parse(raw) as Record<string, NodeApprovalPolicy>) : {};
  } catch {
    return {};
  }
}

function readWorkerSnapshots(): readonly WorkerSnapshotRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WORKER_SNAPSHOTS_KEY);
    return raw ? (JSON.parse(raw) as WorkerSnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

interface ProbeSnapshot {
  readonly ok: boolean;
  readonly latencyMs?: number;
}

interface MachineRow {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly kind: MachineKind;
  readonly isActive: boolean;
}

function normalizeMachineKind(raw?: string): MachineKind {
  if (raw === 'local' || raw === 'remote' || raw === 'ssh' || raw === 'cloud') {
    return raw;
  }
  return 'remote';
}

function toHttpHealthUrl(rawUrl: string): string | null {
  try {
    const normalized = rawUrl.trim().replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
    const parsed = new URL(normalized);
    return `${parsed.origin}/api/health`;
  } catch {
    return null;
  }
}

export const RemoteMachinesPanel: React.FC = () => {
  const t = useTranslator();
  const profiles = useStore(profilesRegistryStore);
  const endpoints = useStore(gatewayEndpointsRegistryStore);
  const gatewayStatus = useStore(gatewayStatusStore);

  const [showAddForm, setShowAddForm] = useState(false);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [kind, setKind] = useState<MachineKind>('remote');
  const [submitting, setSubmitting] = useState(false);

  const [probingId, setProbingId] = useState<string | null>(null);
  const [probes, setProbes] = useState<Readonly<Record<string, ProbeSnapshot>>>({});
  const [activeId, setActiveId] = useState<string>(
    () => profiles.find((p) => p.isDefault)?.id ?? profiles[0]?.id ?? 'default',
  );

  const [termReport, setTermReport] = useState<TerminalBackendsHostResponse | null>(null);
  const [maxWorkers, setMaxWorkers] = useState<number>(4);
  const [idleMinutes, setIdleMinutes] = useState<number>(10);
  const [poolSaving, setPoolSaving] = useState(false);
  const [poolNotice, setPoolNotice] = useState<string | null>(null);
  const [nodePolicies, setNodePolicies] = useState<Readonly<Record<string, NodeApprovalPolicy>>>(
    () => readNodePolicies(),
  );
  const [snapshots, setSnapshots] = useState<readonly WorkerSnapshotRecord[]>(
    () => readWorkerSnapshots(),
  );
  const [snapshotDraft, setSnapshotDraft] = useState('');
  const [snapshotRuntime, setSnapshotRuntime] = useState('node-22-ubuntu');

  const syncMachinesStateToBackend = (
    nextPolicies: Readonly<Record<string, NodeApprovalPolicy>>,
    nextSnapshots: readonly WorkerSnapshotRecord[],
  ): void => {
    if (typeof fetch !== 'function') return;
    void fetch('/api/machines/policy-and-snapshots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodePolicies: nextPolicies, snapshots: nextSnapshots }),
    }).catch((error) => {
      rendererLogger.debug('failed to sync machine policies/snapshots', error);
    });
  };

  const handlePolicyChange = (machineId: string, policy: NodeApprovalPolicy): void => {
    const next = { ...nodePolicies, [machineId]: policy };
    setNodePolicies(next);
    try {
      localStorage.setItem(NODE_POLICY_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage quota errors', error); }
    syncMachinesStateToBackend(next, snapshots);
  };

  const handleCreateSnapshot = (event: React.FormEvent): void => {
    event.preventDefault();
    const clean = snapshotDraft.trim();
    if (!clean) return;
    const entry: WorkerSnapshotRecord = {
      id: `snap-${Date.now().toString(36)}`,
      name: clean,
      baseRuntime: snapshotRuntime,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...snapshots].slice(0, 16);
    setSnapshots(next);
    setSnapshotDraft('');
    try {
      localStorage.setItem(WORKER_SNAPSHOTS_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage quota errors', error); }
    syncMachinesStateToBackend(nodePolicies, next);
  };

  const handleRemoveSnapshot = (id: string): void => {
    const next = snapshots.filter((item) => item.id !== id);
    setSnapshots(next);
    try {
      localStorage.setItem(WORKER_SNAPSHOTS_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage quota errors', error); }
    syncMachinesStateToBackend(nodePolicies, next);
  };

  useEffect(() => {
    if (typeof fetch === 'function') {
      void fetch('/api/machines/policy-and-snapshots')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { nodePolicies?: Record<string, NodeApprovalPolicy>; snapshots?: WorkerSnapshotRecord[] } | null) => {
          if (data?.nodePolicies && Object.keys(data.nodePolicies).length > 0) {
            setNodePolicies(data.nodePolicies);
          }
          if (Array.isArray(data?.snapshots) && data.snapshots.length > 0) {
            setSnapshots(data.snapshots);
          }
        })
        .catch(() => {});
    }
    void loadProfilesRegistry();
    void loadGatewayEndpointsRegistry();
    void fetchTerminalBackends().then((rep) => {
      if (rep) setTermReport(rep);
    });
    void fetchPoolLimits().then((cfg: PoolLimitsConfig | null) => {
      if (cfg) {
        setMaxWorkers(Math.max(1, Math.min(32, cfg.maxBackends || 4)));
        setIdleMinutes(Math.max(1, Math.min(240, Math.round((cfg.idleMs || 600_000) / 60_000))));
      }
    });
  }, []);

  const machines = useMemo<readonly MachineRow[]>(() => {
    const rows: MachineRow[] = [];
    const seenUrls = new Set<string>();

    for (const profile of profiles) {
      const resolvedUrl = profile.url || gatewayStatus.url || 'ws://127.0.0.1:18789';
      seenUrls.add(resolvedUrl);
      rows.push({
        id: profile.id,
        label: profile.label,
        url: resolvedUrl,
        kind: normalizeMachineKind(profile.kind ?? (profile.isDefault ? 'local' : 'remote')),
        isActive: profile.id === activeId,
      });
    }

    for (const ep of endpoints) {
      if (seenUrls.has(ep.url)) continue;
      seenUrls.add(ep.url);
      rows.push({
        id: ep.id || ep.url,
        label: ep.label || ep.url,
        url: ep.url,
        kind: normalizeMachineKind(ep.kind),
        isActive: ep.url === gatewayStatus.url,
      });
    }

    return rows;
  }, [profiles, endpoints, gatewayStatus.url, activeId]);

  const handleProbe = useCallback(async (machine: MachineRow) => {
    if (probingId === machine.id) return;
    setProbingId(machine.id);
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const ipcResult = await probeGatewayEndpoint(machine.url);
      if (ipcResult.ok) {
        const elapsed =
          ipcResult.latencyMs ??
          Math.max(
            1,
            Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
          );
        setProbes((prev) => ({ ...prev, [machine.id]: { ok: true, latencyMs: elapsed } }));
        return;
      }

      const healthUrl = toHttpHealthUrl(machine.url);
      if (healthUrl) {
        const res = await fetch(healthUrl, { method: 'GET' });
        const elapsed = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
        );
        setProbes((prev) => ({
          ...prev,
          [machine.id]: { ok: res.ok, ...(res.ok ? { latencyMs: elapsed } : {}) },
        }));
      } else {
        setProbes((prev) => ({ ...prev, [machine.id]: { ok: false } }));
      }
    } catch {
      setProbes((prev) => ({ ...prev, [machine.id]: { ok: false } }));
    } finally {
      setProbingId(null);
    }
  }, [probingId]);

  const handleAddMachine = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanLabel = label.trim();
    const cleanUrl = url.trim();
    if (!cleanLabel || !cleanUrl || submitting) return;

    setSubmitting(true);
    try {
      const id =
        cleanLabel
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, '-')
          .replace(/^-|-$/g, '') || `node-${Date.now()}`;
      registerProfile({ id, label: cleanLabel, url: cleanUrl, kind });
      await upsertGatewayProfile({ id, label: cleanLabel, url: cleanUrl, kind });
      setLabel('');
      setUrl('');
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async (machineId: string) => {
    setActiveId(machineId);
    await switchActiveProfile(machineId);
  };

  const handleSavePool = async () => {
    setPoolSaving(true);
    setPoolNotice(null);
    const clampedWorkers = Math.max(1, Math.min(32, Math.round(maxWorkers) || 4));
    const clampedIdleMin = Math.max(1, Math.min(240, Math.round(idleMinutes) || 10));
    setMaxWorkers(clampedWorkers);
    setIdleMinutes(clampedIdleMin);
    try {
      await savePoolLimits({
        maxBackends: clampedWorkers,
        idleMs: clampedIdleMin * 60_000,
      });
      setPoolNotice(t('settings.machines.poolSaved'));
    } finally {
      setPoolSaving(false);
    }
  };

  const kindLabel = (k: MachineKind): string => {
    switch (k) {
      case 'local':
        return t('settings.machines.kind.local');
      case 'ssh':
        return t('settings.machines.kind.ssh');
      case 'cloud':
        return t('settings.machines.kind.cloud');
      default:
        return t('settings.machines.kind.remote');
    }
  };

  const KindIcon: React.FC<{ readonly k: MachineKind }> = ({ k }) => {
    if (k === 'local') return <IconDeviceDesktop size={15} stroke={1.7} />;
    if (k === 'ssh') return <IconTerminal2 size={15} stroke={1.7} />;
    if (k === 'cloud') return <IconCloud size={15} stroke={1.7} />;
    return <IconServer size={15} stroke={1.7} />;
  };

  return (
    <div data-testid="remote-machines-panel" className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="m-0 text-[15px] font-semibold text-zv-primary">
            {t('settings.machines.title')}
          </h3>
          <p className="m-0 text-[12.5px] text-zv-muted">
            {t('settings.machines.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="machines-add-toggle-btn"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zv-primary px-3 text-[12px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
        >
          <IconPlus size={14} stroke={2} />
          <span>{t('settings.machines.addNode')}</span>
        </button>
      </div>

      {/* Add Machine Inline Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddMachine(e)}
          data-testid="machines-add-form"
          className="rounded-xl border border-zv-line bg-zv-raised/70 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[11.5px] font-medium text-zv-secondary">
                {t('settings.machines.nodeLabel')}
              </label>
              <input
                type="text"
                data-testid="machines-label-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t('settings.machines.nodeLabelPlaceholder')}
                className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12.5px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11.5px] font-medium text-zv-secondary">
                {t('settings.machines.nodeUrl')}
              </label>
              <input
                type="text"
                data-testid="machines-url-input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t('settings.machines.nodeUrlPlaceholder')}
                className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 font-mono text-[12px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11.5px] font-medium text-zv-secondary">
                {t('settings.machines.nodeKind')}
              </label>
              <select
                data-testid="machines-kind-select"
                value={kind}
                onChange={(e) => setKind(e.target.value as MachineKind)}
                className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12.5px] text-zv-primary outline-none focus:border-zv-accent cursor-pointer"
              >
                <option value="remote">{t('settings.machines.kind.remote')}</option>
                <option value="ssh">{t('settings.machines.kind.ssh')}</option>
                <option value="cloud">{t('settings.machines.kind.cloud')}</option>
                <option value="local">{t('settings.machines.kind.local')}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="h-7 px-3 rounded-lg text-[12px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              data-testid="machines-save-btn"
              disabled={!label.trim() || !url.trim() || submitting}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-zv-accent-solid px-3 text-[12px] font-medium text-zv-accent-contrast hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <IconCheck size={13} stroke={2} />
              <span>{t('action.save')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Registered Machines List */}
      <div className="rounded-xl border border-zv-line/80 bg-zv-canvas overflow-hidden divide-y divide-zv-line/60">
        {machines.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-zv-muted">
            {t('settings.machines.empty')}
          </div>
        ) : (
          machines.map((machine) => {
            const probe = probes[machine.id];
            const isProbing = probingId === machine.id;
            return (
              <div
                key={machine.id}
                data-testid={`machine-row-${machine.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-zv-surface/35 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zv-line/70 bg-zv-surface text-zv-secondary">
                    <KindIcon k={machine.kind} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-zv-primary truncate">
                        {machine.label}
                      </span>
                      <span className="rounded-md bg-zv-sunken px-1.5 py-0.5 text-[10.5px] font-medium text-zv-muted">
                        {kindLabel(machine.kind)}
                      </span>
                      {machine.isActive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-zv-success-soft px-2 py-0.5 text-[10.5px] font-medium text-zv-success">
                          <span className="h-1.5 w-1.5 rounded-full bg-zv-success-solid" />
                          {t('settings.machines.activeBadge')}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-zv-muted truncate">
                      {machine.url}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={nodePolicies[machine.id] ?? 'balanced'}
                    onChange={(e) =>
                      handlePolicyChange(machine.id, e.target.value as NodeApprovalPolicy)
                    }
                    aria-label={`Approval policy for ${machine.label}`}
                    data-testid={`machine-policy-select-${machine.id}`}
                    className="h-7 rounded-md border border-zv-line bg-zv-canvas px-2 text-[11px] font-medium text-zv-secondary outline-none focus:border-zv-accent cursor-pointer"
                  >
                    <option value="strict">Strict</option>
                    <option value="balanced">
                      {t('onboarding.steps.personalization.fields.responseDensity.suggestions.1')}
                    </option>
                    <option value="autonomous">Autonomous</option>
                  </select>

                  {probe && (
                    <span
                      data-testid={`machine-probe-status-${machine.id}`}
                      className={`font-mono text-[11px] px-2 py-0.5 rounded-md border ${
                        probe.ok
                          ? 'border-zv-success/30 bg-zv-success-soft text-zv-success'
                          : 'border-zv-line-danger bg-zv-danger-soft text-zv-danger'
                      }`}
                    >
                      {probe.ok
                        ? `${t('settings.machines.reachable')}${probe.latencyMs ? ` · ${probe.latencyMs}ms` : ''}`
                        : t('settings.machines.unreachable')}
                    </span>
                  )}

                  <button
                    type="button"
                    data-testid={`machine-probe-btn-${machine.id}`}
                    disabled={isProbing}
                    onClick={() => void handleProbe(machine)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <IconRefresh size={12} className={isProbing ? 'animate-spin' : ''} />
                    <span>
                      {isProbing ? t('settings.machines.probing') : t('settings.machines.probe')}
                    </span>
                  </button>

                  {!machine.isActive && (
                    <button
                      type="button"
                      data-testid={`machine-activate-btn-${machine.id}`}
                      onClick={() => void handleActivate(machine.id)}
                      className="inline-flex h-7 items-center rounded-md border border-zv-line bg-zv-raised px-2.5 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      {t('settings.machines.activate')}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Cloud Workers / Sandbox Pool Capacity */}
      <section className="rounded-xl border border-zv-line/80 bg-zv-raised/45 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconCpu size={15} stroke={1.7} className="text-zv-secondary" />
            <div>
              <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                {t('settings.machines.poolTitle')}
              </h4>
              <p className="m-0 text-[11.5px] text-zv-muted">
                {t('settings.machines.poolSubtitle')}
              </p>
            </div>
          </div>

          {termReport?.active && (
            <span className="rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 font-mono text-[10.5px] text-zv-muted">
              {termReport.active}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="space-y-1">
            <label
              htmlFor="machines-max-workers"
              className="block text-[11.5px] font-medium text-zv-secondary"
            >
              {t('settings.machines.maxWorkers')}
            </label>
            <input
              id="machines-max-workers"
              data-testid="machines-max-workers-input"
              type="number"
              min={1}
              max={32}
              value={maxWorkers}
              onChange={(e) => setMaxWorkers(Number(e.target.value))}
              className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 font-mono text-[12.5px] text-zv-primary outline-none focus:border-zv-accent"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="machines-idle-min"
              className="block text-[11.5px] font-medium text-zv-secondary"
            >
              {t('settings.machines.idleMinutes')}
            </label>
            <input
              id="machines-idle-min"
              data-testid="machines-idle-min-input"
              type="number"
              min={1}
              max={240}
              value={idleMinutes}
              onChange={(e) => setIdleMinutes(Number(e.target.value))}
              className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 font-mono text-[12.5px] text-zv-primary outline-none focus:border-zv-accent"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="machines-save-pool-btn"
              disabled={poolSaving}
              onClick={() => void handleSavePool()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-3 text-[12px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-50 transition-colors cursor-pointer"
            >
              <IconCheck size={13} stroke={2} />
              <span>{t('settings.machines.savePool')}</span>
            </button>
            {poolNotice && (
              <span
                data-testid="machines-pool-notice"
                className="text-[11.5px] font-medium text-zv-success"
              >
                {poolNotice}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Cloud Worker Environment Snapshots */}
      <section
        className="rounded-xl border border-zv-line/80 bg-zv-raised/45 p-4 space-y-3"
        data-testid="cloud-worker-snapshots-section"
      >
        <div className="flex items-center gap-2">
          <IconLayersSubtract size={15} stroke={1.7} className="text-zv-secondary" />
          <div>
            <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
              Cloud Worker Snapshots
            </h4>
            <p className="m-0 text-[11.5px] text-zv-muted">
              Save reusable runtime snapshots for fast sandboxed cloud worker warm starts.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateSnapshot} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={snapshotDraft}
            onChange={(e) => setSnapshotDraft(e.target.value)}
            placeholder="Snapshot name (e.g. monorepo-ci-base)"
            data-testid="worker-snapshot-name-input"
            className="flex-1 min-w-[180px] h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
          />
          <select
            value={snapshotRuntime}
            onChange={(e) => setSnapshotRuntime(e.target.value)}
            aria-label="Snapshot base runtime"
            className="h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12px] text-zv-primary outline-none focus:border-zv-accent cursor-pointer"
          >
            <option value="node-22-ubuntu">Node 22 · Ubuntu</option>
            <option value="python-312-debian">Python 3.12 · Debian</option>
            <option value="rust-stable-alpine">Rust Stable · Alpine</option>
          </select>
          <button
            type="submit"
            data-testid="worker-snapshot-create-btn"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-3 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <IconPlus size={13} />
            <span>Create Snapshot</span>
          </button>
        </form>

        {snapshots.length > 0 && (
          <div className="space-y-1.5">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                data-testid={`worker-snapshot-row-${snap.id}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 py-2 text-[12px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-zv-primary truncate">{snap.name}</span>
                  <span className="rounded-md bg-zv-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-zv-muted">
                    {snap.baseRuntime}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveSnapshot(snap.id)}
                  aria-label={`Remove snapshot ${snap.name}`}
                  className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-danger cursor-pointer"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <CloudTransferSection />

      <p className="m-0 text-[11.5px] text-zv-muted">
        {t('settings.machines.chatHint')}
      </p>
    </div>
  );
};
