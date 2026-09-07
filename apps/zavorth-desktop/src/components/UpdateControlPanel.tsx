import { t } from '../i18n';
import type { DesktopUpdateStatus } from '../desktop-state/desktopUpdate';

export function UpdateControlPanel(props: {
  status: DesktopUpdateStatus | null;
  busy?: boolean;
  onCheck(): void | Promise<void>;
  onDownload?(): void | Promise<void>;
  onInstall?(): void | Promise<void>;
  onDefer?(): void | Promise<void>;
  onRollback?(): void | Promise<void>;
  onOpenSetup?(): void | Promise<void>;
  onOpenGithub?(): void | Promise<void>;
}) {
  const status = props.status;
  return (
    <section className="zvd-update-panel" aria-label={t('updates.panel')}>
      <header className="zvd-update-panel__header">
        <div>
          <strong>{t('settingsView.installSection')}</strong>
          <p>
            {status?.message
              || t('updates.description')}
          </p>
        </div>
        <span className={`zvd-readiness-badge tone-${toneForState(status?.state)}`}>
          {labelForState(status?.state)}
        </span>
      </header>

      <div className="zvd-update-panel__meta">
        <div><span>{t('updates.current')}</span><strong>{status?.currentVersion || '0.1.0'}</strong></div>
        <div><span>{t('updates.latest')}</span><strong>{status?.latestVersion || '—'}</strong></div>
        <div><span>{t('updates.channel')}</span><strong>{status?.channel || 'github'}</strong></div>
        <div><span>{t('updates.source')}</span><strong>{status?.source || 'github'}</strong></div>
        <div><span>{t('updates.repo')}</span><strong>{status?.githubRepo || 'zavorth/zavorth'}</strong></div>
        <div><span>{t('updates.checked')}</span><strong>{status?.checkedAt ? new Date(status.checkedAt).toLocaleString() : t('updates.never')}</strong></div>
      </div>

      {status?.releaseNotes?.length ? (
        <ul className="zvd-update-panel__notes">
          {status.releaseNotes.map(note => <li key={note}>{note}</li>)}
        </ul>
      ) : null}

      <div className="zvd-update-panel__actions">
        <button type="button" className="zvd-btn-primary" disabled={props.busy} onClick={() => void props.onCheck()}>
          {t('updates.checkGithub')}
        </button>
        {(props.onOpenGithub || props.onDownload) && (
          <button
            type="button"
            className="zvd-btn-secondary"
            disabled={props.busy}
            onClick={() => void (props.onOpenGithub || props.onDownload)?.()}
          >
            {t('updates.openReleases')}
          </button>
        )}
        {props.onDownload && status?.canDownloadLater && status?.state === 'available' && (
          <button type="button" className="zvd-btn-secondary" disabled={props.busy} onClick={() => void props.onDownload?.()}>
            {t('updates.openPackage')}
          </button>
        )}
        {props.onInstall && (
          <button type="button" className="zvd-btn-secondary" disabled={props.busy} onClick={() => void props.onInstall?.()}>
            {t('updates.installViaSetup')}
          </button>
        )}
        {props.onDefer && (status?.state === 'available' || status?.state === 'ready-to-install') && (
          <button type="button" className="zvd-btn-secondary" disabled={props.busy} onClick={() => void props.onDefer?.()}>
            {t('updates.defer')}
          </button>
        )}
        {props.onRollback && status?.canRollback && (
          <button type="button" className="zvd-btn-secondary" disabled={props.busy} onClick={() => void props.onRollback?.()}>
            {t('updates.rollbackInfo')}
          </button>
        )}
        {props.onOpenSetup && (
          <button type="button" className="zvd-btn-secondary" onClick={() => void props.onOpenSetup?.()}>
            {t('updates.openSetup')}
          </button>
        )}
      </div>
    </section>
  );
}

function labelForState(state?: DesktopUpdateStatus['state'] | null): string {
  switch (state) {
    case 'available': return t('updates.state.available');
    case 'ready-to-install': return t('updates.state.readyToInstall');
    case 'deferred': return t('updates.state.deferred');
    case 'installing': return t('updates.state.installing');
    case 'rollback-available': return t('updates.state.rollbackAvailable');
    case 'unconfigured': return t('updates.state.unconfigured');
    case 'error': return t('updates.state.error');
    case 'checking': return t('updates.state.checking');
    default: return t('updates.state.channel');
  }
}

function toneForState(state?: DesktopUpdateStatus['state'] | null): 'ready' | 'warning' | 'danger' | 'muted' {
  if (state === 'error') return 'danger';
  if (state === 'available' || state === 'ready-to-install' || state === 'deferred') return 'warning';
  if (state === 'up-to-date' || state === 'rollback-available') return 'ready';
  return 'muted';
}
