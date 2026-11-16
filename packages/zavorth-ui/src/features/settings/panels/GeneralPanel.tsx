import { useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../../icons/Icon';
import { Input } from '../../../primitives/Input';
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
 * Authentic Desktop General Settings tab for Zavorth.
 * Directly mirrors the flat canvas, uppercase section tags, and hairline rows of Hermes Desktop.
 */
export function GeneralPanel({ host }: GeneralPanelProps): ReactElement {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<ZavorthLocale | null | undefined>(undefined);
  const [failedChoice, setFailedChoice] = useState<{ readonly locale: ZavorthLocale | null } | null>(null);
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

  const handleToggleResumeSession = (): void => {
    const next = !resumeSession;
    setResumeSession(next);
    try {
      localStorage.setItem('zv-pref-resume-session', String(next));
    } catch {
      // Ignore local storage error
    }
  };

  const handleToggleAutocomplete = (): void => {
    const next = !inlineAutocomplete;
    setInlineAutocomplete(next);
    try {
      localStorage.setItem('zv-pref-inline-autocomplete', String(next));
    } catch {
      // Ignore local storage error
    }
  };

  const handleToggleDoubleClickEdit = (): void => {
    const next = !doubleClickEdit;
    setDoubleClickEdit(next);
    try {
      localStorage.setItem('zv-pref-double-click-edit', String(next));
    } catch {
      // Ignore local storage error
    }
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
    ? t('settings.general.languageSystem')
    : LOCALE_DESCRIPTORS[selectedLocale ?? 'en']?.nativeName ?? selectedLocale;

  return (
    <div className="zv-settings__panel">
      {/* Top Header Title */}
      <header className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.general.title') || 'General'}</h2>
      </header>

      {/* 1. LANGUAGE & REGION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.general.languageTitle') || 'LANGUAGE & REGION'}
        </h3>

        <div className="zv-settings__row zv-settings__row--stacked">
          <div className="zv-settings__row-main">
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
              className={cx('zv-settings__locale-trigger', isPickerOpen && 'is-open')}
              onClick={() => setIsPickerOpen((prev) => !prev)}
              aria-expanded={isPickerOpen}
              data-testid="settings-locale-card"
            >
              <Icon
                name={followsSystem ? 'chrome.device-desktop' : 'chrome.world'}
                size={14}
                className="zv-settings__locale-trigger-icon"
              />
              <span className="zv-settings__locale-trigger-text">{currentDisplayName}</span>
              <Icon name={isPickerOpen ? 'chrome.chevron-up' : 'chrome.chevron-down'} size={12} />
            </button>
          </div>

          {/* Expandable Language Dropdown Tray */}
          <div
            className={cx('zv-settings__locale-tray', isPickerOpen ? 'is-expanded' : 'is-collapsed')}
            data-testid="settings-locale-dropdown"
          >
            <div className="zv-settings__locale-tray-inner">
              <Input
                label={t('settings.general.languageSearch')}
                placeholder={t('settings.general.languagePlaceholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="zv-settings__locale-search"
              />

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
        </div>
      </div>

      {/* 2. STARTUP & SESSION RECOVERY */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">STARTUP & SESSION RECOVERY</h3>

        {/* Row 1: Resume Last Session */}
        <div className="zv-settings__row">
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

        {/* Row 2: Default Workspace Path */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Default Workspace Path</span>
            <span className="zv-settings__row-desc">
              Base filesystem directory for projects, terminal sessions, and living canvases.
            </span>
          </div>
          <div className="zv-settings__path-badge" title={host.systemInfo?.workspacePath ?? 'C:\\DEV WORKSPACE'}>
            <Icon name="chrome.folder" size={13} className="zv-settings__path-icon" />
            <span className="zv-settings__path-text">{host.systemInfo?.workspacePath ?? 'C:\\DEV WORKSPACE'}</span>
          </div>
        </div>
      </div>

      {/* 3. COMPOSER & EDITOR */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">COMPOSER & EDITOR</h3>

        {/* Row 1: Inline Autocomplete */}
        <div className="zv-settings__row">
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

        {/* Row 2: Double-Click Live Text Edit */}
        <div className="zv-settings__row">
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
      </div>

      {/* 4. UPDATES & CHANNELS */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">UPDATES & CHANNELS</h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Update Channel</span>
            <span className="zv-settings__row-desc">Version 2.0.0 is the latest stable build.</span>
          </div>
          <div className="zv-settings__channel-controls">
            <div className="zv-settings__select-wrapper">
              <select className="zv-settings__select" defaultValue="stable" aria-label="Update Channel">
                <option value="stable">Stable (Curated)</option>
                <option value="nightly">Nightly (Dev)</option>
              </select>
              <Icon name="chrome.chevron-down" size={12} className="zv-settings__select-chevron" />
            </div>
            <button type="button" className="zv-settings__btn-secondary">
              <Icon name="chrome.refresh" size={12} />
              <span>Check</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5. TELEMETRY & SOVEREIGNTY */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">TELEMETRY & SOVEREIGNTY</h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Anonymous Diagnostics</span>
            <span className="zv-settings__row-desc">
              Help improve stability by sending anonymous crash reports. Zero chat content is ever sent.
            </span>
          </div>
          <input
            type="checkbox"
            className="zv-settings__toggle-checkbox"
            checked={false}
            readOnly
            aria-label="Anonymous Diagnostics"
          />
        </div>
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
      {selected ? <Icon name="chrome.check" size={14} className="zv-settings__locale-check" /> : null}
    </label>
  );
}
