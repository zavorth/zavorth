import { atom } from 'nanostores';
import {
  DEFAULT_LOCALE,
  EN_MESSAGES,
  RAW_DICTIONARIES,
  resolveLocale,
  type MessageKey,
  type ZavorthLocale,
} from '@zavorth/ui';
import type {
  LocalePreferencePayload,
  LocaleTranslateRequest,
  LocaleTranslateResponse,
} from '../../../electron/bridge/IpcContracts.js';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import { desktopBridge } from '../bridge/DesktopBridge';
import { rendererLogger } from '../logging/rendererLogger.js';

/**
 * The desktop's locale.
 *
 * The order is deliberate: the operator's choice wins, the operating system's
 * language comes next, and the product's own catalogue is always present, so
 * the surface renders before the runtime has answered anything.
 */
export const localeStore = atom<ZavorthLocale>(DEFAULT_LOCALE);

/**
 * The translations the runtime produced, per locale.
 *
 * They are keyed by locale because an answer for one language is wrong for
 * another: a single flat map would let the Spanish answer for German stay on
 * screen after the operator switched. The catalogue that ships inside the
 * design system remains the floor, and the runtime only fills the gaps.
 */
export const localeOverridesStore = atom<
  Readonly<Partial<Record<ZavorthLocale, Readonly<Record<string, string>>>>>
>({});

/** The locale the operator chose, or `null` when the system decides. */
export const localePreferenceStore = atom<LocalePreferencePayload>(null);

/** The newest language change the operator asked for. */
let latestLocaleRequest = 0;

/**
 * The locale choice could not be written to disk.
 *
 * The choice is live in the window even when this is thrown: the operator
 * sees the language they picked, and is told that it will not survive a
 * restart.
 */
export class LocalePersistenceError extends Error {
  constructor(locale: ZavorthLocale | null) {
    super(`The locale preference could not be persisted: ${locale ?? 'system'}`);
    this.name = 'LocalePersistenceError';
  }
}

/**
 * Resolves the locale synchronously from the stored preference and the system
 * language. Secondary windows (such as the companion) that render before the
 * async preference load use this instead of `initializeLocale`.
 *
 * @returns The resolved locale.
 */
export function resolveDesktopLocale(): ZavorthLocale {
  const preference = localePreferenceStore.get();
  const systemLocale = typeof navigator === 'undefined' ? null : navigator.language;
  return preference ? resolveLocale(preference) : resolveLocale(systemLocale);
}

/**
 * Resolves the locale the desktop starts in.
 *
 * @returns The resolved locale.
 */
export async function initializeLocale(): Promise<ZavorthLocale> {
  let preference: LocalePreferencePayload = null;
  try {
    preference = await desktopBridge.sendIpc<LocalePreferencePayload>(IPC_CHANNELS.LOCALE_GET);
  } catch (error) {
    rendererLogger.error('Failed to read the locale preference:', error);
  }

  localePreferenceStore.set(preference);

  const systemLocale = typeof navigator === 'undefined' ? null : navigator.language;
  const resolved = preference ? resolveLocale(preference) : resolveLocale(systemLocale);

  localeStore.set(resolved);
  void requestMissingTranslations();
  return resolved;
}

/**
 * Changes the locale and persists the choice.
 *
 * The change is applied to the window even when the disk refuses it, because
 * the operator asked for this language now. The failure is raised instead of
 * swallowed, so the surface can tell the operator that the choice will not
 * survive a restart.
 *
 * The operator's last word is the one that counts. Two changes can be on
 * their way at the same time, and an older one that answers late must not put
 * its language back on the screen, nor report a failure about a language the
 * operator has already replaced.
 *
 * @param locale - The locale to use, or `null` to follow the system again.
 * @returns The locale that is now active.
 * @throws LocalePersistenceError - When the choice could not be written to disk.
 */
export async function setLocale(locale: ZavorthLocale | null): Promise<ZavorthLocale> {
  const requestId = latestLocaleRequest + 1;
  latestLocaleRequest = requestId;

  let persisted = true;
  try {
    await desktopBridge.sendIpc<void, LocalePreferencePayload>(IPC_CHANNELS.LOCALE_SET, locale);
  } catch (error) {
    rendererLogger.error('Failed to persist the locale preference:', error);
    persisted = false;
  }

  const resolved = locale ? resolveLocale(locale) : resolveLocale(navigator?.language ?? null);

  if (latestLocaleRequest !== requestId) {
    return resolved;
  }

  localePreferenceStore.set(locale);
  localeStore.set(resolved);

  void requestMissingTranslations();

  if (!persisted) {
    throw new LocalePersistenceError(locale);
  }

  return resolved;
}

let inFlightTranslationKey: string | null = null;

/**
 * The entries the bundled catalogue does not cover for this locale.
 *
 * Uses RAW_DICTIONARIES (never EN-merged DICTIONARIES) so gaps are genuinely
 * detected and eligible for on-demand AI runtime translation, excluding entries
 * already cached in localeOverridesStore.
 */
export function missingEntries(locale: ZavorthLocale): Record<string, string> {
  if (locale === 'en') return {};
  const dictionary = RAW_DICTIONARIES[locale] ?? {};
  const existingOverrides = localeOverridesStore.get()[locale] ?? {};
  const catalogue: Readonly<Record<MessageKey, string>> = EN_MESSAGES;
  const missing: Record<string, string> = {};

  for (const key of Object.keys(catalogue) as MessageKey[]) {
    if (dictionary[key] === undefined && existingOverrides[key] === undefined) {
      missing[key] = catalogue[key];
    }
  }

  return missing;
}

/**
 * Asks the runtime for the entries the bundled catalogue does not cover.
 *
 * The answer is merged into the overrides of the locale it belongs to. A
 * failure leaves the shipped catalogue in place: a missing translation is
 * never a broken screen.
 */
export async function requestMissingTranslations(): Promise<number> {
  const locale = localeStore.get();
  const entries = missingEntries(locale);
  const missingCount = Object.keys(entries).length;
  if (missingCount === 0) return 0;

  const flightKey = `${locale}:${missingCount}`;
  if (inFlightTranslationKey === flightKey) return 0;
  inFlightTranslationKey = flightKey;

  try {
    const response = await desktopBridge.sendIpc<LocaleTranslateResponse, LocaleTranslateRequest>(
      IPC_CHANNELS.LOCALE_TRANSLATE,
      { locale, entries },
    );
    const translations = response?.translations ?? {};
    const count = Object.keys(translations).length;
    if (count > 0) {
      const current = localeOverridesStore.get();
      localeOverridesStore.set({
        ...current,
        [locale]: { ...(current[locale] ?? {}), ...translations },
      });
    }
    return count;
  } catch (error) {
    rendererLogger.error('The runtime could not translate the missing entries:', error);
    return 0;
  } finally {
    if (inFlightTranslationKey === flightKey) {
      inFlightTranslationKey = null;
    }
  }
}
