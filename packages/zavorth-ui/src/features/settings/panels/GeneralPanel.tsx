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
import { SettingsSection } from '../SettingsSection';
import type { SettingsHost } from '../types';

export interface GeneralPanelProps {
  readonly host: SettingsHost;
}

/**
 * Modern, compact General tab for application settings.
 * Features a space-efficient collapsible language picker and authentic desktop preferences.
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

  const currentSubtext = followsSystem
    ? systemHint
    : (LOCALE_DESCRIPTORS[selectedLocale ?? 'en']?.englishName ?? '');

  return (
    <div className="zv-settings__general-sections">
      {/* 1. Language Section with Compact Dropdown */}
      <SettingsSection
        title={t('settings.general.languageTitle')}
        description={t('settings.general.languageDescription')}
      >
        <div className="zv-settings__locale">
          {/* Compact Selected Language Trigger Card */}
          <div
            className={cx('zv-settings__locale-card', isPickerOpen && 'is-open')}
            onClick={() => setIsPickerOpen((prev) => !prev)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsPickerOpen((prev) => !prev);
              }
            }}
            data-testid="settings-locale-card"
          >
            <div className="zv-settings__locale-card-content">
              <div className="zv-settings__locale-card-icon-box">
                <Icon
                  name={followsSystem ? 'chrome.device-desktop' : 'chrome.world'}
                  size={16}
                  className="zv-settings__locale-card-icon"
                />
              </div>
              <div className="zv-settings__locale-card-text">
                <span className="zv-settings__locale-card-title">{currentDisplayName}</span>
                <span className="zv-settings__locale-card-subtext">{currentSubtext}</span>
              </div>
            </div>

            <button
              type="button"
              className="zv-settings__locale-toggle-btn"
              onClick={(e) => {
                e.stopPropagation();
                setIsPickerOpen((prev) => !prev);
              }}
              data-testid="settings-locale-toggle"
              aria-expanded={isPickerOpen}
            >
              <span>{isPickerOpen ? (t('action.done') || 'Done') : (t('action.expand') || 'Change')}</span>
              <Icon name={isPickerOpen ? 'chrome.chevron-up' : 'chrome.chevron-down'} size={12} />
            </button>
          </div>

          {/* Collapsible Compact Dropdown Menu */}
          <div
            className={cx('zv-settings__locale-dropdown', isPickerOpen ? 'is-expanded' : 'is-collapsed')}
            data-testid="settings-locale-dropdown"
          >
            <div className="zv-settings__locale-dropdown-inner">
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
      </SettingsSection>

      {/* 2. Application Behavior Preferences */}
      <SettingsSection
        title={t('settings.general.behaviorTitle')}
        description={t('settings.general.behaviorDescription')}
      >
        <div className="zv-settings__preference-group">
          <label className="zv-settings__preference-row">
            <div className="zv-settings__preference-info">
              <span className="zv-settings__preference-title">{t('settings.general.resumeSessionTitle')}</span>
              <span className="zv-settings__preference-description">
                {t('settings.general.resumeSessionDescription')}
              </span>
            </div>
            <input
              type="checkbox"
              className="zv-settings__toggle-checkbox"
              checked={resumeSession}
              onChange={handleToggleResumeSession}
            />
          </label>

          <label className="zv-settings__preference-row">
            <div className="zv-settings__preference-info">
              <span className="zv-settings__preference-title">{t('settings.general.inlineAutocompleteTitle')}</span>
              <span className="zv-settings__preference-description">
                {t('settings.general.inlineAutocompleteDescription')}
              </span>
            </div>
            <input
              type="checkbox"
              className="zv-settings__toggle-checkbox"
              checked={inlineAutocomplete}
              onChange={handleToggleAutocomplete}
            />
          </label>

          <label className="zv-settings__preference-row">
            <div className="zv-settings__preference-info">
              <span className="zv-settings__preference-title">{t('settings.general.doubleClickEditTitle')}</span>
              <span className="zv-settings__preference-description">
                {t('settings.general.doubleClickEditDescription')}
              </span>
            </div>
            <input
              type="checkbox"
              className="zv-settings__toggle-checkbox"
              checked={doubleClickEdit}
              onChange={handleToggleDoubleClickEdit}
            />
          </label>
        </div>
      </SettingsSection>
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
