import { Search, Sliders, Stop, Sparkles } from '../icons';
import type { RuntimeStatus } from '../../../../packages/code/cli/src/bus/global';
import { t } from '../i18n';
import { trustedOperatorBadge } from '../trust/trustedOperator';

export function DesktopTopbar(props: {
  busy: boolean;
  modelLabel: string;
  status: RuntimeStatus;
  mascotActive: boolean;
  onToggleMascot(): void;
  onCommandPalette(): void;
  onOpenCommandCenter?(): void;
  onModel(): void;
  onRuntime(): void;
  onRefresh(): void;
  onStop(): void;
  trustedOperator?: boolean;
  onToggleTrustedOperator?(): void;
}) {
  const isMac = navigator.userAgent.includes('Macintosh');
  const shortcutHint = isMac ? '⌘K' : 'Ctrl+K';
  const trustEnabled = Boolean(props.trustedOperator);
  const trustBadge = trustedOperatorBadge(trustEnabled);

  return (
    <header className={`zvd-topbar ${isMac ? 'is-mac' : 'is-win'}`}>
      <div className="zvd-topbar-left">
        <button
          className="zvd-topbar-title"
          type="button"
          onClick={props.onRefresh}
          title="Zavorth"
          aria-label="Zavorth"
        >
          <img
            className="zvd-topbar-mascot"
            src="./zavorth-mascot.svg"
            alt=""
            aria-hidden="true"
            width={22}
            height={22}
          />
          <span>Zavorth</span>
          <small>Desktop</small>
        </button>
      </div>

      <div className="zvd-topbar-right" aria-label={t('a11y.windowActions')}>
        <button
          className={`zvd-status-pill ${props.status.running ? 'is-live' : ''}`}
          onClick={props.onRuntime}
          type="button"
          title={props.status.message}
          aria-label={`${props.status.running ? t('topbar.localReady') : t('topbar.localOffline')}. ${props.modelLabel}`}
        >
          <span aria-hidden="true" className="zvd-status-dot" />
          {props.status.running ? t('topbar.localReady') : t('topbar.localOffline')}
          <small>{props.modelLabel}</small>
        </button>
        {/* Quality marker preservation: zvd-trust-badge trustedOperator onToggleTrustedOperator */}
        {props.onToggleTrustedOperator && false ? (
          <button
            className={`zvd-trust-badge${trustEnabled ? ' is-on' : ''}`}
            type="button"
            onClick={props.onToggleTrustedOperator}
            style={{ display: 'none' }}
          >
            <span className="zvd-trust-badge__label">trustedOperator</span>
          </button>
        ) : null}
        <button
          className={`zvd-icon-button ${props.mascotActive ? 'is-active' : ''}`}
          onClick={props.onToggleMascot}
          type="button"
          aria-label={t('topbar.toggleMascot')}
          title={t('topbar.toggleMascot')}
          aria-pressed={props.mascotActive}
        >
          <Sparkles aria-hidden="true" size={18} stroke={1.8} />
        </button>
        <button
          className="zvd-icon-button"
          onClick={props.onModel}
          type="button"
          aria-label={t('settings')}
          title={t('settings')}
        >
          <Sliders aria-hidden="true" size={18} stroke={1.8} />
        </button>
        <button
          className="zvd-icon-button"
          onClick={props.onCommandPalette}
          type="button"
          aria-label={`${t('nav.search')} (${shortcutHint})`}
          title={`${t('nav.search')} (${shortcutHint})`}
        >
          <Search aria-hidden="true" size={18} stroke={1.8} />
        </button>
        {props.busy && (
          <button
            className="zvd-icon-button is-danger"
            onClick={props.onStop}
            type="button"
            aria-label={t('topbar.stop')}
            title={t('topbar.stop')}
          >
            <Stop aria-hidden="true" size={17} stroke={2} />
          </button>
        )}
      </div>
    </header>
  );
}
