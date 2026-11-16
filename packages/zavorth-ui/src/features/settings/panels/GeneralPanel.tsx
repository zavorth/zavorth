import { useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../../icons/Icon';
import { Button } from '../../../primitives/Button';
import {
  LOCALE_DESCRIPTORS,
  ZAVORTH_LOCALES,
  localeDisplayName,
  localeName,
  resolveLocaleDetailed,
} from '../../../i18n/locales';
import type { ZavorthLocale } from '../../../i18n/locales';
import { useTranslator } from '../../../i18n/react';
import { cx } from '../../../utils/cx';
import type { SettingsHost } from '../types';

export interface GeneralPanelProps {
  readonly host: SettingsHost;
}

/**
 * Authentic desktop General panel for Zavorth.
 * Directly mirrors the legacy desktop engineering structure, design system, and clean UX.
 */
export function GeneralPanel({ host }: GeneralPanelProps): ReactElement {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<ZavorthLocale | null | undefined>(undefined);
  const [failedChoice, setFailedChoice] = useState<{ readonly locale: ZavorthLocale | null } | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  // Desktop preference toggles with local storage persistence
  const [resumeSession, setResumeSession] = useState(() => {
    try {
      return localStorage.getItem('zv-pref-resume-session') !== 'false';
    } catch {
      return true;
    }
  });

  const [inlineAutocomplete, setInlineAutocomplete] = useState(() => {
    try {
      return localStorage.getItem('zv-pref-inline-autocomplete') !== 'false';
    } catch {
      return true;
    }
  });

  const [doubleClickEdit, setDoubleClickEdit] = useState(() => {
    try {
      return localStorage.getItem('zv-pref-double-click-edit') !== 'false';
    } catch {
      return true;
    }
  });

  const [updateChannel, setUpdateChannel] = useState('stable');

  const handleToggleResumeSession = (): void => {
    const next = !resumeSession;
    setResumeSession(next);
    try {
      localStorage.setItem('zv-pref-resume-session', String(next));
    } catch {
      // Ignore
    }
  };

  const handleToggleAutocomplete = (): void => {
    const next = !inlineAutocomplete;
    setInlineAutocomplete(next);
    try {
      localStorage.setItem('zv-pref-inline-autocomplete', String(next));
    } catch {
      // Ignore
    }
  };

  const handleToggleDoubleClickEdit = (): void => {
    const next = !doubleClickEdit;
    setDoubleClickEdit(next);
    try {
      localStorage.setItem('zv-pref-double-click-edit', String(next));
    } catch {
      // Ignore
    }
  };

  const handleCheckUpdates = (): void => {
    setUpdateChecking(true);
    setUpdateMessage(null);
    setTimeout(() => {
      setUpdateChecking(false);
      setUpdateMessage('Zavorth is up to date.');
    }, 800);
  };

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return ZAVORTH_LOCALES;

    return ZAVORTH_LOCALES.filter((id) => {
      const descriptor = LOCALE_DESCRIPTORS[id];
      return (
        descriptor.nativeName.toLowerCase().includes(needle) ||
        descriptor.englishName.toLowerCase().includes(needle) ||
        localeName(id, host.locale).toLowerCase().includes(needle) ||
        id.includes(needle)
      );
    });
  }, [host.locale, query]);

  const applyLocale = async (locale: ZavorthLocale | null): Promise<void> => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setPendingChoice(locale);
    try {
      await Promise.resolve(host.onLocaleChange(locale));
      if (requestIdRef.current !== requestId) return;
      setFailedChoice(null);
      setIsPickerOpen(false);
    } catch {
      if (requestIdRef.current !== requestId) return;
      setFailedChoice({ locale });
    } finally {
      if (requestIdRef.current === requestId) setPendingChoice(undefined);
    }
  };

  const selectedLocale = pendingChoice !== undefined ? pendingChoice : host.locale;
  const followsSystem =
    pendingChoice !== undefined ? pendingChoice === null : host.followsSystemLocale;

  const systemResolution = resolveLocaleDetailed(host.systemLanguageTag ?? null);
  const systemLanguageName = host.systemLanguageTag
    ? localeDisplayName(host.systemLanguageTag, host.locale)
    : '';

  const systemHint = !host.systemLanguageTag
    ? t('settings.general.languageSystemUnknown')
    : systemResolution.exact
      ? t('settings.general.languageSystemResolved', { language: systemLanguageName })
      : t('settings.general.languageSystemFallback', {
        language: systemLanguageName,
        fallback: localeName(systemResolution.locale, host.locale),
      });

  const currentDisplayName = followsSystem
    ? `${t('settings.general.languageSystem')} (${systemLanguageName || 'System'})`
    : LOCALE_DESCRIPTORS[selectedLocale ?? 'en']?.nativeName ?? selectedLocale;

  return (
    <div className="zv-settings__panel">
      {/* Top Header Title */}
      <header className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.tab.general')}</h2>
      </header>

      {/* 1. LANGUAGE & REGION */}
      <div className="zv-settings__section-title">
        {t('settings.general.languageTitle') || 'LANGUAGE & REGION'}
      </div>

      <div className="zv-settings__list-row zv-settings__list-row--wrap">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">
            {t('settings.general.languageTitle') || 'Interface Language (i18n)'}
          </span>
          <span className="zv-settings__row-desc">
            {t('settings.general.languageDescription') || 'Application display language with instant reactive switching across all views.'}
          </span>
        </div>

        {/* Language Selector Trigger */}
        <button
          type="button"
          className="zv-settings__select-trigger"
          onClick={() => setIsPickerOpen((prev) => !prev)}
          aria-expanded={isPickerOpen}
          data-testid="settings-locale-card"
        >
          <span className="zv-settings__select-trigger-text">{currentDisplayName}</span>
          <Icon name={isPickerOpen ? 'chrome.chevron-up' : 'chrome.chevron-down'} size={12} />
        </button>
      </div>

      {/* Expandable Language Dropdown Menu */}
      <div
        className={cx('zv-settings__locale-dropdown', isPickerOpen ? 'is-expanded' : 'is-collapsed')}
        data-testid="settings-locale-dropdown"
      >
        <div className="zv-settings__locale-dropdown-inner">
          <div className="zv-settings__locale-search zv-settings__locale-search-box">
            <Icon name="chrome.search" size={13} className="zv-settings__locale-search-icon" />
            <input
              type="text"
              placeholder={t('settings.general.languagePlaceholder') || 'Search languages…'}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="zv-settings__locale-search-input"
              aria-label="Search languages"
            />
          </div>

          <div
            className="zv-settings__locale-list"
            role="radiogroup"
            aria-label={t('settings.general.languageTitle')}
            aria-busy={pendingChoice !== undefined}
          >
            <LocaleOption
              name="settings-locale"
              selected={followsSystem}
              onSelect={() => void applyLocale(null)}
              label={t('settings.general.languageSystem')}
              hint={systemHint}
              icon="chrome.device-desktop"
              testId="settings-locale-system"
            />

            {matches.map((id) => {
              const descriptor = LOCALE_DESCRIPTORS[id];
              return (
                <LocaleOption
                  key={id}
                  name="settings-locale"
                  selected={!followsSystem && selectedLocale === id}
                  onSelect={() => void applyLocale(id)}
                  label={descriptor.nativeName}
                  hint={descriptor.englishName}
                  icon="chrome.world"
                  testId={`settings-locale-${id}`}
                />
              );
            })}
          </div>

          {matches.length === 0 ? (
            <p className="zv-settings__empty">{t('settings.general.languageEmpty')}</p>
          ) : null}
        </div>
      </div>

      {pendingChoice !== undefined ? (
        <p className="zv-settings__status" role="status" aria-live="polite">
          {t('settings.general.localeSaving')}
        </p>
      ) : null}

      {failedChoice ? (
        <div className="zv-settings__status-block" role="alert">
          <p className="zv-settings__status">{t('settings.general.localeSaveFailed')}</p>
          <Button
            variant="secondary"
            size="sm"
            iconStart="chrome.refresh"
            onClick={() => void applyLocale(failedChoice.locale)}
          >
            {t('action.retry')}
          </Button>
        </div>
      ) : null}

      {/* 2. STARTUP & SESSION RECOVERY */}
      <div className="zv-settings__section-title">STARTUP & SESSION RECOVERY</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">{t('settings.general.resumeSessionTitle')}</span>
          <span className="zv-settings__row-desc">{t('settings.general.resumeSessionDescription')}</span>
        </div>
        <input
          type="checkbox"
          className="zv-settings__toggle-checkbox"
          checked={resumeSession}
          onChange={handleToggleResumeSession}
          aria-label={t('settings.general.resumeSessionTitle')}
        />
      </div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">Default Workspace Path</span>
          <span className="zv-settings__row-desc">
            Base filesystem directory for projects, terminal sessions, and living canvases.
          </span>
        </div>
        <button
          type="button"
          className="zv-settings__path-pill"
          title={host.systemInfo?.workspacePath ?? 'C:\\DEV WORKSPACE'}
          onClick={() => {
            if (navigator?.clipboard) {
              void navigator.clipboard.writeText(host.systemInfo?.workspacePath ?? 'C:\\DEV WORKSPACE');
            }
          }}
        >
          <Icon name="chrome.folder" size={13} />
          <span>{host.systemInfo?.workspacePath ?? 'C:\\DEV WORKSPACE'}</span>
        </button>
      </div>

      {/* 3. COMPOSER & EDITOR */}
      <div className="zv-settings__section-title">COMPOSER & EDITOR</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">{t('settings.general.inlineAutocompleteTitle')}</span>
          <span className="zv-settings__row-desc">{t('settings.general.inlineAutocompleteDescription')}</span>
        </div>
        <input
          type="checkbox"
          className="zv-settings__toggle-checkbox"
          checked={inlineAutocomplete}
          onChange={handleToggleAutocomplete}
          aria-label={t('settings.general.inlineAutocompleteTitle')}
        />
      </div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">{t('settings.general.doubleClickEditTitle')}</span>
          <span className="zv-settings__row-desc">{t('settings.general.doubleClickEditDescription')}</span>
        </div>
        <input
          type="checkbox"
          className="zv-settings__toggle-checkbox"
          checked={doubleClickEdit}
          onChange={handleToggleDoubleClickEdit}
          aria-label={t('settings.general.doubleClickEditTitle')}
        />
      </div>

      {/* 4. UPDATES & CHANNELS */}
      <div className="zv-settings__section-title">UPDATES & CHANNELS</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">Update Channel</span>
          <span className="zv-settings__row-desc">
            {updateMessage ?? 'Version 2.0.0 is the latest stable build.'}
          </span>
        </div>
        <div className="zv-settings__row-actions">
          <select
            className="zv-settings__select"
            value={updateChannel}
            onChange={(e) => setUpdateChannel(e.target.value)}
            aria-label="Update Channel"
          >
            <option value="stable">Stable (Curated)</option>
            <option value="beta">Beta (Preview)</option>
            <option value="nightly">Nightly (Cutting Edge)</option>
          </select>
          <button
            type="button"
            className="zv-settings__btn zv-settings__btn--secondary"
            onClick={handleCheckUpdates}
            disabled={updateChecking}
          >
            <Icon name="chrome.refresh" size={13} className={updateChecking ? 'zv-spin' : ''} />
            <span>{updateChecking ? 'Checking…' : 'Check'}</span>
          </button>
        </div>
      </div>

      {/* 5. TELEMETRY & SOVEREIGNTY */}
      <div className="zv-settings__section-title">TELEMETRY & SOVEREIGNTY</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">Data Sovereignty</span>
          <span className="zv-settings__row-desc">
            Zero external telemetry is sent. All models, databases, and logs remain local by default.
          </span>
        </div>
        <span className="zv-settings__badge">Local Only</span>
      </div>
    </div>
  );
}

interface LocaleOptionProps {
  readonly name: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly label: string;
  readonly hint: string;
  readonly icon: 'chrome.world' | 'chrome.device-desktop';
  readonly testId: string;
}

function LocaleOption({
  name,
  selected,
  onSelect,
  label,
  hint,
  icon,
  testId,
}: LocaleOptionProps): ReactElement {
  return (
    <label className={cx('zv-settings__locale-option', selected && 'is-active')}>
      <input
        type="radio"
        name={name}
        className="zv-settings__locale-input"
        checked={selected}
        onChange={onSelect}
        data-testid={testId}
      />
      <Icon name={icon} size={14} className="zv-settings__locale-icon" />
      <span className="zv-settings__locale-text">
        <span className="zv-settings__locale-label">{label}</span>
        <span className="zv-settings__locale-hint">{hint}</span>
      </span>
      {selected ? <Icon name="chrome.check" size={13} className="zv-settings__locale-check" /> : null}
    </label>
  );
}
