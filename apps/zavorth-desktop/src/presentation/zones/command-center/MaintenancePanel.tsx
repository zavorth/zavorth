import React, { useCallback, useEffect, useState } from 'react';
import { IconDatabase, IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { rendererLogger } from '@/core/logging/rendererLogger';
import {
  createGatewayDbBackup,
  fetchGatewayDbBackups,
  type DbBackupRecord,
} from '@/core/settings/DomainRuntimeConsumers';
import { SystemDoctorSection } from '@/presentation/zones/settings/panels/SystemDoctorSection';

/**
 * Maintenance section of the Command Center (legacy parity, ADR-058 Fase 2).
 *
 * Doctor and database-backup actions reuse the canonical transports the
 * Settings host panels already use. The legacy spawn actions (curator,
 * memory reset, debug share, security audit) have no canonical endpoint in
 * the new runtime yet, so they are intentionally absent here rather than
 * simulated — see the parity matrix note on legacy:command-center.
 */
export const MaintenancePanel: React.FC<{ className?: string }> = ({ className = '' }) => {
  const t = useTranslator();
  const [backups, setBackups] = useState<readonly DbBackupRecord[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');

  const refreshBackups = useCallback(async () => {
    setBackupsLoading(true);
    try {
      const outcome = await fetchGatewayDbBackups();
      if (outcome.ok) {
        setBackups(outcome.backups);
      } else {
        rendererLogger.debug('CommandCenter maintenance: backup list unavailable', outcome.error);
      }
    } catch (error) {
      rendererLogger.debug('CommandCenter maintenance: backup list failed', error);
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBackups();
  }, [refreshBackups]);

  const handleCreateBackup = useCallback(async () => {
    setBackupBusy(true);
    setBackupNotice('');
    try {
      const created = await createGatewayDbBackup();
      if (created.ok) {
        setBackupNotice(t('settings.host.backup.createdOk', { name: created.filename }));
        await refreshBackups();
      } else {
        setBackupNotice(
          t('settings.host.backup.unavailable', {
            reason: created.error || 'Could not create backup.',
          }),
        );
      }
    } catch (error) {
      rendererLogger.debug('CommandCenter maintenance: backup creation failed', error);
      setBackupNotice(
        t('settings.host.backup.unavailable', {
          reason: error instanceof Error ? error.message : 'Could not create backup.',
        }),
      );
    } finally {
      setBackupBusy(false);
    }
  }, [refreshBackups, t]);

  return (
    <div className={`space-y-4 ${className}`}>
      <SystemDoctorSection />

      <div
        data-testid="command-center-backups"
        className="rounded-2xl border border-zv-line/70 bg-zv-surface/70 p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-medium text-zv-primary">
              <IconDatabase size={15} className="text-zv-accent shrink-0" />
              <span>{t('settings.host.backup.title')}</span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-zv-muted leading-snug">
              {t('settings.host.backup.description')}
            </p>
            <p className="mt-1 text-[11.5px] text-zv-muted">
              {t('settings.host.backup.count', { count: backups.length })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="command-center-backup-refresh"
              disabled={backupsLoading}
              onClick={() => void refreshBackups()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zv-raised hover:bg-zv-hover border border-zv-line px-3 py-1.5 text-[11.5px] font-medium text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
            >
              <IconRefresh size={13} className={backupsLoading ? 'animate-spin' : ''} />
              <span>{t('settings.host.backup.refresh')}</span>
            </button>
            <button
              type="button"
              data-testid="command-center-backup-create"
              disabled={backupBusy}
              onClick={() => void handleCreateBackup()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zv-raised hover:bg-zv-hover border border-zv-line px-3 py-1.5 text-[11.5px] font-medium text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
            >
              <span>{backupBusy ? t('settings.host.backup.creating') : t('settings.host.backup.create')}</span>
            </button>
          </div>
        </div>
        {backupNotice ? (
          <p className="text-[11.5px] text-zv-muted" data-testid="command-center-backup-notice">
            {backupNotice}
          </p>
        ) : null}
        {backups.length > 0 ? (
          <ul className="space-y-1">
            {backups.slice(0, 5).map((backup) => (
              <li key={backup.id} className="text-[11.5px] text-zv-muted truncate">
                {backup.filename} · {backup.createdAt}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
};
