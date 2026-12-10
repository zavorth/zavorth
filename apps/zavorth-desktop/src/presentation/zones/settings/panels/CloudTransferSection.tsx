import React, { useEffect, useState } from 'react';
import { IconCloudUpload, IconRotate2 } from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

interface CloudTransferSummary {
  readonly transferId: string;
  readonly undoPointId: string;
  readonly totalChunks: number;
  readonly totalBytes: number;
  readonly targetProvider: string;
  readonly targetWorkspacePath: string;
  readonly appliedAt: number;
}

export const CloudTransferSection: React.FC = () => {
  const [targetProvider, setTargetProvider] = useState('hetzner-vps');
  const [targetWorkspacePath, setTargetWorkspacePath] = useState('/srv/zavorth-agent');
  const [keepHost, setKeepHost] = useState(true);
  const [disableMessagingBots, setDisableMessagingBots] = useState(true);
  const [pauseRoutines, setPauseRoutines] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lastTransfer, setLastTransfer] = useState<CloudTransferSummary | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetchGatewayHttpJson<{ readonly ok?: boolean; readonly lastTransfer?: CloudTransferSummary | null }>(
      '/api/cloud/transfer/status',
    )
      .then((res) => {
        if (res.ok && res.data?.lastTransfer) {
          setLastTransfer(res.data.lastTransfer);
        }
      })
      .catch(() => undefined);
  }, []);

  const handleMigrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetProvider.trim() || !targetWorkspacePath.trim() || busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetchGatewayHttpJson<{ ok: boolean } & CloudTransferSummary>(
        '/api/cloud/transfer/migrate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetProvider: targetProvider.trim(),
            targetWorkspacePath: targetWorkspacePath.trim(),
            keepHost,
            disableMessagingBots,
            pauseRoutines,
          }),
        },
      );
      if (res.ok && res.data) {
        setLastTransfer(res.data);
        setStatusMessage(
          `Snapshot sent in ${res.data.totalChunks} verified chunk(s) (${res.data.totalBytes} bytes).`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!lastTransfer?.undoPointId || busy) return;
    setBusy(true);
    try {
      const res = await fetchGatewayHttpJson<{ readonly ok?: boolean }>('/api/cloud/transfer/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ undoPointId: lastTransfer.undoPointId }),
      });
      if (res.ok) {
        setLastTransfer(null);
        setStatusMessage('Rollback completed to pre-migration Undo Point.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-testid="cloud-transfer-section"
      className="rounded-xl border border-zv-line bg-zv-raised/50 p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold text-zv-primary">
            Cloud Sync &amp; Workspace Transfer
          </h3>
          <p className="text-[11.5px] text-zv-muted">
            Safely move your local agent setup to a remote server with automatic rollback protection.
          </p>
        </div>
        {lastTransfer ? (
          <button
            type="button"
            data-testid="cloud-transfer-undo-btn"
            disabled={busy}
            onClick={() => void handleUndo()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-3 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-50 cursor-pointer"
          >
            <IconRotate2 size={13} />
            <span>Undo Transfer</span>
          </button>
        ) : null}
      </div>

      <form onSubmit={(e) => void handleMigrate(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-[11px] font-medium text-zv-secondary">
          <span>Target Server / Host</span>
          <input
            type="text"
            data-testid="cloud-transfer-provider-input"
            value={targetProvider}
            onChange={(e) => setTargetProvider(e.target.value)}
            placeholder="e.g. hetzner-vps"
            className="h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12px] font-normal text-zv-primary outline-none"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-zv-secondary">
          <span>Remote Folder</span>
          <input
            type="text"
            data-testid="cloud-transfer-path-input"
            value={targetWorkspacePath}
            onChange={(e) => setTargetWorkspacePath(e.target.value)}
            placeholder="/srv/zavorth-agent"
            className="h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12px] font-normal text-zv-primary outline-none"
          />
        </label>

        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3.5 text-[11.5px] text-zv-secondary">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={keepHost} onChange={(e) => setKeepHost(e.target.checked)} />
              <span>Keep host config</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={disableMessagingBots}
                onChange={(e) => setDisableMessagingBots(e.target.checked)}
              />
              <span>Pause bots on arrival</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={pauseRoutines} onChange={(e) => setPauseRoutines(e.target.checked)} />
              <span>Pause schedules</span>
            </label>
          </div>

          <button
            type="submit"
            data-testid="cloud-transfer-migrate-btn"
            disabled={busy || !targetProvider.trim() || !targetWorkspacePath.trim()}
            style={{
              background: 'var(--zv-alias-surface-inverse)',
              color: 'var(--zv-alias-text-inverse)',
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <IconCloudUpload size={13} />
            <span>{busy ? 'Transferring...' : 'Transfer to Cloud'}</span>
          </button>
        </div>
      </form>

      {statusMessage ? (
        <div
          data-testid="cloud-transfer-status-msg"
          className="rounded-lg border border-zv-line-subtle bg-zv-sunken/70 px-3 py-2 text-[11.5px] text-zv-primary"
        >
          {statusMessage}
        </div>
      ) : null}
    </section>
  );
};
