import React, { useCallback, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import type {
  DevicePairListResult,
  SessionBranchesListResult,
  UpdateStatusResult,
  WorkboardSnapshotResult,
} from '@zavorth/gateway-client-core';
import type {
  ModelFolderRecord,
  ProviderRadarSnapshot,
  RadarEndpointDescriptor,
} from '../../../../../electron/bridge/IpcContracts.js';
import { activeSessionIdStore } from '@/core/session/SessionBus';
import { $providersList } from '@/core/providers/ProvidersBus';
import {
  addWorkboardItem,
  approvePendingDevice,
  assignModelsToFolder,
  checkGatewayUpdates,
  deleteModelFolder,
  fetchGatewayUpdateStatus,
  fetchPairedDevices,
  fetchProviderRadarSnapshots,
  fetchSessionBranches,
  fetchWorkboard,
  listModelFolders,
  probeRadarProviders,
  rejectPendingDevice,
  removePairedDevice,
  renamePairedDevice,
  revokePairedDeviceToken,
  rewindGatewaySession,
  rotatePairedDeviceToken,
  runGatewayUpdate,
  saveModelFolder,
  switchGatewaySessionBranch,
  toggleWorkboardItemAction,
} from '@/core/settings/DomainRuntimeConsumers';

export interface CockpitOpsSectionProps {
  readonly domainId: string;
}

export const CockpitOpsSection: React.FC<CockpitOpsSectionProps> = ({ domainId }) => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore) || 'main';

  const [devices, setDevices] = useState<DevicePairListResult | null>(null);
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [rotatedToken, setRotatedToken] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusResult | null>(null);

  const [board, setBoard] = useState<WorkboardSnapshotResult | null>(null);
  const [boardDraft, setBoardDraft] = useState('');
  const [branches, setBranches] = useState<SessionBranchesListResult | null>(null);
  const [rewindEntryDraft, setRewindEntryDraft] = useState('');

  const refreshGatewayOps = useCallback(async () => {
    const [pairList, upd] = await Promise.all([fetchPairedDevices(), fetchGatewayUpdateStatus()]);
    if (pairList) setDevices(pairList);
    if (upd) setUpdateStatus(upd);
  }, []);

  const refreshChatOps = useCallback(async () => {
    const [wb, br] = await Promise.all([
      fetchWorkboard(activeSessionId),
      fetchSessionBranches(activeSessionId),
    ]);
    if (wb) setBoard(wb);
    if (br) setBranches(br);
  }, [activeSessionId]);

  useEffect(() => {
    if (domainId === 'connections' || domainId === 'gateway') {
      void refreshGatewayOps();
    } else if (domainId === 'chat') {
      void refreshChatOps();
    }
  }, [domainId, refreshGatewayOps, refreshChatOps]);

  if (domainId === 'connections' || domainId === 'gateway') {
    return (
      <div
        data-testid="cockpit-gateway-ops"
        className="space-y-3 pt-3"
      >
        <div className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-[13px] font-medium text-zv-primary">
                {t('cockpit.devices.title')}
              </h4>
              <p className="text-[12px] text-zv-muted mt-0.5">
                {devices && (devices.paired ?? []).length > 0
                  ? `${devices.paired.length} ${t('cockpit.devices.title').toLowerCase()}`
                  : t('cockpit.devices.emptyPaired')}
              </p>
            </div>
            <button
              type="button"
              data-testid="cockpit-devices-refresh"
              onClick={() => void refreshGatewayOps()}
              className="rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-3 py-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
            >
              {t('cockpit.devices.refresh')}
            </button>
          </div>

        {rotatedToken && (
          <div
            data-testid="cockpit-rotated-token"
            className="px-3 py-2 rounded-xl border border-zv-line-success bg-zv-success-soft text-zv-success text-[12px] font-mono break-all"
          >
            {t('cockpit.devices.rotatedToken')} {rotatedToken}
          </div>
        )}

        {devices && (devices.pending ?? []).length > 0 && (
          <div className="space-y-1.5">
            {(devices?.pending ?? []).map((req) => (
              <div
                key={req.requestId}
                data-testid={`cockpit-pending-device-${req.requestId}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-zv-line/50 bg-zv-sunken/70 text-[12px]"
              >
                <span className="font-mono truncate text-zv-primary">{req.deviceId}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid={`cockpit-approve-device-${req.requestId}`}
                    onClick={() => void approvePendingDevice(req.requestId).then(() => refreshGatewayOps())}
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-zv-accent-solid text-zv-canvas cursor-pointer"
                  >
                    {t('cockpit.devices.approve')}
                  </button>
                  <button
                    type="button"
                    data-testid={`cockpit-reject-device-${req.requestId}`}
                    onClick={() => void rejectPendingDevice(req.requestId).then(() => refreshGatewayOps())}
                    className="rounded-full px-2.5 py-0.5 text-[11px] border border-zv-line text-zv-secondary hover:text-zv-primary cursor-pointer"
                  >
                    {t('cockpit.devices.reject')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {devices && (devices.paired ?? []).length > 0 && (
          <div className="space-y-1.5">
            {(devices?.paired ?? []).map((dev) => (
              <div
                key={dev.deviceId}
                data-testid={`cockpit-paired-device-${dev.deviceId}`}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
              >
                <div className="min-w-0">
                  <span className="font-medium">{dev.operatorLabel || dev.deviceId}</span>
                  <span className="ml-2 font-mono text-[10px] opacity-75">{dev.role}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <input
                    type="text"
                    value={renameDrafts[dev.deviceId] ?? ''}
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({ ...prev, [dev.deviceId]: e.target.value }))
                    }
                    placeholder={t('cockpit.devices.renamePlaceholder')}
                    className="w-28 px-1.5 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const label = (renameDrafts[dev.deviceId] ?? '').trim();
                      if (!label) return;
                      void renamePairedDevice(dev.deviceId, label).then(() => refreshGatewayOps());
                    }}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                  >
                    {t('cockpit.devices.rename')}
                  </button>
                  <button
                    type="button"
                    data-testid={`cockpit-rotate-token-${dev.deviceId}`}
                    onClick={() =>
                      void rotatePairedDeviceToken(dev.deviceId, dev.role).then((res) => {
                        if (res?.token) setRotatedToken(res.token);
                        void refreshGatewayOps();
                      })
                    }
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                  >
                    {t('cockpit.devices.rotateToken')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void revokePairedDeviceToken(dev.deviceId, dev.role).then(() => refreshGatewayOps())
                    }
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                  >
                    {t('cockpit.devices.revokeToken')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void removePairedDevice(dev.deviceId).then(() => refreshGatewayOps())}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-danger)] cursor-pointer"
                  >
                    {t('cockpit.devices.remove')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        </div>

        <div className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-[13px] font-medium text-zv-primary">
                {t('cockpit.updates.title')}
              </h4>
              {updateStatus && (updateStatus.currentVersion || updateStatus.statusText) && (
                <p data-testid="cockpit-update-version" className="text-[12px] text-zv-muted mt-0.5">
                  {updateStatus.currentVersion && updateStatus.latestVersion
                    ? `${t('cockpit.updates.version', {
                        current: updateStatus.currentVersion,
                        latest: updateStatus.latestVersion,
                      })}${updateStatus.statusText ? ` · ${updateStatus.statusText}` : ''}`
                    : updateStatus.statusText}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="cockpit-updates-check"
                onClick={() => void checkGatewayUpdates().then((next) => next && setUpdateStatus(next))}
                className="rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-3 py-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              >
                {t('cockpit.updates.check')}
              </button>
              {updateStatus?.updateAvailable && (
                <button
                  type="button"
                  data-testid="cockpit-updates-run"
                  onClick={() => void runGatewayUpdate().then((next) => next && setUpdateStatus(next))}
                  className="rounded-full px-3 py-1 text-[11.5px] font-medium bg-zv-primary text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {t('cockpit.updates.run')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (domainId === 'chat') {
    return (
      <div
        data-testid="cockpit-chat-ops"
        className="space-y-3 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs"
      >
        <div className="font-medium text-[var(--zv-alias-text-primary)]">
          {t('cockpit.workboard.title')}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="cockpit-workboard-input"
            value={boardDraft}
            onChange={(e) => setBoardDraft(e.target.value)}
            placeholder={t('cockpit.workboard.addPlaceholder')}
            className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <button
            type="button"
            data-testid="cockpit-workboard-add"
            onClick={() => {
              const title = boardDraft.trim();
              if (!title) return;
              void addWorkboardItem(activeSessionId, title).then((next) => {
                if (next) {
                  setBoard(next);
                  setBoardDraft('');
                }
              });
            }}
            className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
          >
            {t('cockpit.workboard.add')}
          </button>
        </div>

        {board && board.items.length === 0 ? (
          <div className="text-[11px] text-[var(--zv-alias-text-muted)]">
            {t('cockpit.workboard.empty')}
          </div>
        ) : (
          <div className="space-y-1">
            {board?.items.map((item) => (
              <div
                key={item.id}
                data-testid={`cockpit-workboard-item-${item.id}`}
                className="flex items-center justify-between gap-2 px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
              >
                <span className={item.status === 'done' ? 'line-through opacity-60' : ''}>
                  {item.title}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void toggleWorkboardItemAction(
                      activeSessionId,
                      item.id,
                      item.status === 'done' ? 'reopen' : 'complete',
                    ).then((next) => next && setBoard(next))
                  }
                  className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                >
                  {item.status === 'done' ? t('cockpit.workboard.reopen') : t('cockpit.workboard.complete')}
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-[var(--zv-alias-border-subtle)] space-y-2">
          <div className="font-medium text-[var(--zv-alias-text-primary)]">
            {t('cockpit.branches.title')}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="cockpit-rewind-input"
              value={rewindEntryDraft}
              onChange={(e) => setRewindEntryDraft(e.target.value)}
              placeholder={t('cockpit.branches.rewindPlaceholder')}
              className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] font-mono"
            />
            <button
              type="button"
              data-testid="cockpit-rewind-btn"
              onClick={() => {
                const entryId = rewindEntryDraft.trim();
                if (!entryId) return;
                void rewindGatewaySession(activeSessionId, entryId).then(() => {
                  setRewindEntryDraft('');
                  void refreshChatOps();
                });
              }}
              className="px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] cursor-pointer"
            >
              {t('cockpit.branches.rewind')}
            </button>
          </div>
          {branches && (
            <div className="space-y-1">
              {branches.branches.map((branch) => {
                const isActive = branch.id === branches.activeBranchId;
                return (
                  <div
                    key={branch.id}
                    data-testid={`cockpit-branch-${branch.id}`}
                    className="flex items-center justify-between px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
                  >
                    <span className="font-mono">{branch.label}</span>
                    {isActive ? (
                      <span className="text-[10px] font-medium text-[var(--zv-alias-text-success)]">
                        {t('cockpit.branches.active')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void switchGatewaySessionBranch(activeSessionId, branch.id).then(() =>
                            void refreshChatOps(),
                          )
                        }
                        className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                      >
                        {t('cockpit.branches.switch')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
};

export const ProviderRadarAndFoldersSection: React.FC = () => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [snapshots, setSnapshots] = useState<readonly ProviderRadarSnapshot[]>([]);
  const [scanning, setScanning] = useState(false);
  const [folders, setFolders] = useState<readonly ModelFolderRecord[]>([]);
  const [folderNameDraft, setFolderNameDraft] = useState('');
  const [assignDrafts, setAssignDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    void fetchProviderRadarSnapshots().then(setSnapshots);
    void listModelFolders().then(setFolders);
  }, []);

  const handleScanAll = async () => {
    setScanning(true);
    try {
      const descriptors: RadarEndpointDescriptor[] = providers
        .filter((provider) => provider.baseUrl.trim().length > 0)
        .map((provider) => {
          const base = provider.baseUrl.replace(/\/+$/, '');
          return {
            id: provider.id,
            label: provider.name,
            modelsUrl: base.endsWith('/models') ? base : `${base}/models`,
          };
        });
      const results = await probeRadarProviders(descriptors);
      setSnapshots(results);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div
      data-testid="providers-radar-and-folders"
      className="space-y-4 rounded-xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] p-4 text-xs"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-[var(--zv-alias-text-primary)]">
            {t('providers.radar.title')}
          </span>
          <button
            type="button"
            data-testid="providers-radar-scan"
            disabled={scanning}
            onClick={() => void handleScanAll()}
            className="px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] cursor-pointer disabled:opacity-50"
          >
            {scanning ? t('providers.radar.scanning') : t('providers.radar.scanAll')}
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="text-[11px] text-[var(--zv-alias-text-muted)]">
            {t('providers.radar.empty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {snapshots.map((snap) => (
              <div
                key={snap.provider}
                data-testid={`radar-snapshot-${snap.provider}`}
                className="flex items-center justify-between px-2.5 py-1.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
              >
                <span className="font-medium truncate">{snap.label}</span>
                <span className="font-mono text-[10px] text-[var(--zv-alias-text-muted)]">
                  {snap.status}
                  {snap.latencyMs !== null ? ` · ${snap.latencyMs}ms` : ''}
                  {` · ${snap.modelCount}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[var(--zv-alias-border-subtle)] space-y-2">
        <div className="font-medium text-[var(--zv-alias-text-primary)]">
          {t('providers.folders.title')}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="model-folder-name-input"
            value={folderNameDraft}
            onChange={(e) => setFolderNameDraft(e.target.value)}
            placeholder={t('providers.folders.namePlaceholder')}
            className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <button
            type="button"
            data-testid="model-folder-create-btn"
            onClick={() => {
              const label = folderNameDraft.trim();
              if (!label) return;
              void saveModelFolder({ label }).then((next) => {
                setFolders(next);
                setFolderNameDraft('');
              });
            }}
            className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
          >
            {t('providers.folders.create')}
          </button>
        </div>

        <div className="space-y-1.5">
          {folders.map((folder) => (
            <div
              key={folder.id}
              data-testid={`model-folder-row-${folder.id}`}
              className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
            >
              <div className="min-w-0">
                <span className="mr-1.5">{folder.icon}</span>
                <span className="font-medium">{folder.label}</span>
                <span className="ml-2 font-mono text-[10px] opacity-75">
                  ({folder.modelIds.length})
                </span>
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={assignDrafts[folder.id] ?? ''}
                  onChange={(e) =>
                    setAssignDrafts((prev) => ({ ...prev, [folder.id]: e.target.value }))
                  }
                  placeholder={t('providers.folders.assignPlaceholder')}
                  className="w-32 px-1.5 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const modelId = (assignDrafts[folder.id] ?? '').trim();
                    if (!modelId) return;
                    void assignModelsToFolder(folder.id, [...folder.modelIds, modelId]).then((next) => {
                      setFolders(next);
                      setAssignDrafts((prev) => ({ ...prev, [folder.id]: '' }));
                    });
                  }}
                  className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
                >
                  {t('providers.folders.assign')}
                </button>
                {!folder.smartRule && (
                  <button
                    type="button"
                    data-testid={`model-folder-delete-${folder.id}`}
                    onClick={() => void deleteModelFolder(folder.id).then(setFolders)}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-danger)] cursor-pointer"
                  >
                    {t('providers.folders.delete')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
