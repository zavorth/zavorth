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
 * The general tab.
 *
 * It holds the decisions about how the app behaves for the operator as a
 * person: the language it speaks. The theme is not here — a theme is an
 * identity, and identity gets its own tab.
 */
export function GeneralPanel({ host }: GeneralPanelProps): ReactElement {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [pendingChoice, setPendingChoice] = useState<ZavorthLocale | null | undefined>(undefined);
  const [failedChoice, setFailedChoice] = useState<{ readonly locale: ZavorthLocale | null } | null>(null);
  const requestIdRef = useRef(0);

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

  /**
   * Applies a language choice.
   *
   * The operator may choose again while the host is still answering. Only the
   * newest choice owns the screen: an older answer that arrives late must not
   * clear the state of the choice the operator is waiting for, nor report a
   * failure about a language they have already replaced.
   */
  const applyLocale = async (locale: ZavorthLocale | null): Promise<void> => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setPendingChoice(locale);
    try {
      await Promise.resolve(host.onLocaleChange(locale));
      if (requestIdRef.current !== requestId) return;
      setFailedChoice(null);
    } catch {
      if (requestIdRef.current !== requestId) return;
      setFailedChoice({ locale });
    } finally {
      if (requestIdRef.current === requestId) setPendingChoice(undefined);
    }
  };

  /*
   * The choice the operator just made is the one on screen, even before the
   * host has answered. The controls stay enabled while the answer is on its
   * way: a control that is disabled under the operator's finger loses the
   * focus, and the keyboard walk through the list ends there.
   */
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

  return (
    <SettingsSection
      title={t('settings.general.languageTitle')}
      description={t('settings.general.languageDescription')}
    >
      <div className="zv-settings__locale">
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
                icon="chrome.language"
                testId={`settings-locale-${id}`}
              />
            );
          })}
        </div>

        {pendingChoice !== undefined ? (
          <p className="zv-settings__status" role="status" aria-live="polite">
            {t('settings.general.localeSaving')}
          </p>
        ) : null}

        {matches.length === 0 ? (
          <p className="zv-settings__empty">{t('settings.general.languageEmpty')}</p>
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
  );
}

interface LocaleOptionProps {
  readonly name: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly label: string;
  readonly hint: string;
  readonly icon: 'chrome.language' | 'chrome.device-desktop';
  readonly testId: string;
}

/**
 * One row of the language list.
 *
 * The row states the language the way its own speakers write it, and says the
 * English name underneath, so the operator finds their language whether they
 * remember its name in English or in their own script. The control is a
 * native radio button: the browser then owns the keyboard contract of a
 * radio group, and the operator gets arrow keys for free.
 */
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
