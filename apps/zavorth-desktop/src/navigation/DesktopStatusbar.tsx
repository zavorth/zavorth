import { Core, Folder, Sliders, Terminal } from '../icons';
import { t } from '../i18n';
import type { CodeBridgeSummary, RuntimeStatus } from '../global';
import type { DesktopPanel } from '../slashCommands';
import type { DesktopWorkspaceScope } from '../workspaceScopes';

export function DesktopStatusbar(props: {
  bottomPanelOpen: boolean;
  codeBridge: CodeBridgeSummary;
  effort: string;
  modelLabel: string;
  status: RuntimeStatus;
  workspaceScope: DesktopWorkspaceScope;
  onOpenWorkspace(): void;
  onOpenSettings(): void;
  onRuntimeStateAction(input: { domain: string; operation: string; metadata?: Record<string, unknown> }): void | Promise<void>;
  onPanel(panel: DesktopPanel): void;
  onToggleBottomPanel(): void;
  onOpenCodeBridge(): void;
  onRuntimeStart?(): void | Promise<void>;
}) {
  const statusRecord = props.status as RuntimeStatus & { model?: unknown; version?: unknown };
  const runtimeLabel = props.status.running ? t('runtime.online') : t('runtime.offline');
  const modelLabel = statusRecord.model ? String(statusRecord.model) : props.modelLabel;
  const versionLabel = statusRecord.version ? String(statusRecord.version) : t('runtime.localDesktop');
  const effortKey = ['low', 'medium', 'high', 'ultra'].includes(props.effort) ? props.effort : 'medium';
  const effortLabel = t(`effort.${effortKey}`);
  const scopeLabel = props.workspaceScope.shortLabel || props.workspaceScope.label;
  const operate = (domain: string, operation: string, metadata?: Record<string, unknown>) => {
    void props.onRuntimeStateAction({ domain, operation, metadata });
  };

  return (
    <footer className="zvd-statusbar" aria-label={t('statusbar.label')}>
      <div className="zvd-statusbar-group">
        <button
          className={`zvd-statusbar-item ${props.status.running ? 'is-live' : 'is-offline'}`}
          type="button"
          onClick={() => {
            operate('gateway', 'sync', { control: 'runtime-status' });
            if (!props.status.running && props.onRuntimeStart) {
              void props.onRuntimeStart();
              return;
            }
            props.onOpenSettings();
          }}
          title={
            !props.status.running
              ? `${runtimeLabel} — ${t('runtime.start')}`
              : (props.status.message || runtimeLabel)
          }
          aria-label={
            !props.status.running
              ? `${runtimeLabel} — ${t('runtime.start')}`
              : (props.status.message || runtimeLabel)
          }
        >
          <span aria-hidden="true" className="zvd-status-dot" />
          <span>{runtimeLabel}</span>
          {!props.status.running && props.onRuntimeStart && (
            <span className="zvd-statusbar-start-pill">{t('runtime.start')}</span>
          )}
        </button>
        <button
          className={`zvd-statusbar-icon ${props.bottomPanelOpen ? 'is-active' : ''}`}
          type="button"
          onClick={() => {
            operate('session', props.bottomPanelOpen ? 'sync' : 'open', { control: 'terminal' });
            props.onToggleBottomPanel();
          }}
          aria-label={t('statusbar.toggleTerminal')}
          title={`${t('statusbar.toggleTerminal')} (Ctrl+J)`}
        >
          <Terminal aria-hidden="true" size={16} stroke={1.8} />
        </button>
      </div>

      <div className="zvd-statusbar-group is-right">
        <button
          className={`zvd-statusbar-item zvd-code-bridge-status ${props.codeBridge.tone === 'ready' ? 'is-live' : ''}`}
          type="button"
          onClick={props.onOpenCodeBridge}
          title={props.codeBridge.detail}
          aria-label={`${props.codeBridge.label}. ${props.codeBridge.detail}`}
        >
          <span aria-hidden="true" className="zvd-status-dot" />
          <span>{props.codeBridge.label}</span>
        </button>
        <button
          className="zvd-statusbar-item"
          type="button"
          onClick={() => {
            operate('context', 'open', {
              control: 'workspace',
              workspaceId: props.workspaceScope.id,
              workspacePath: props.workspaceScope.path || null,
            });
            props.onOpenWorkspace();
          }}
          title={props.workspaceScope.path || scopeLabel}
        >
          <Folder aria-hidden="true" size={16} stroke={1.8} />
          <span>{scopeLabel}</span>
        </button>
        <button
          className="zvd-statusbar-item"
          type="button"
          onClick={() => {
            operate('gateway', 'open', { control: 'model-picker', modelLabel });
            props.onPanel('settings');
          }}
          title={t('statusbar.modelSettings')}
          aria-label={t('statusbar.modelSettings')}
        >
          <Core aria-hidden="true" size={16} stroke={1.8} />
          <span>{modelLabel}</span>
        </button>
        <button
          className="zvd-statusbar-item"
          type="button"
          onClick={() => {
            operate('agents', 'sync', { control: 'effort', effort: props.effort });
            props.onOpenSettings();
          }}
          title={t('statusbar.effortSettings')}
          aria-label={t('statusbar.effortSettings')}
        >
          <Sliders aria-hidden="true" size={16} stroke={1.8} />
          <span>{effortLabel}</span>
        </button>
        <span className="zvd-statusbar-text">{versionLabel}</span>
      </div>
    </footer>
  );
}
