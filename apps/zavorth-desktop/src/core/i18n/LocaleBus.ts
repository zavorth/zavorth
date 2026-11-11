import { atom } from 'nanostores';
import {
  DEFAULT_LOCALE,
  DICTIONARIES,
  EN_MESSAGES,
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

/**
 * The desktop's locale.
 *
 * The order is deliberate: the operator's choice wins, the operating system's
 * language comes next, and English is the floor. The catalogue that ships
 * inside the design system is always present, so the surface renders before
 * the runtime has answered anything.
 */
export const localeStore = atom<ZavorthLocale>(DEFAULT_LOCALE);

/**
 * The translations the runtime produced for this locale.
 *
 * They are merged over the bundled catalogue, so a key the runtime knows is
 * translated even when the shipped dictionary does not carry it yet.
 */
export const localeOverridesStore = atom<Readonly<Record<string, string>>>({});

/** The locale the operator chose, or `null` when the system decides. */
export const localePreferenceStore = atom<LocalePreferencePayload>(null);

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
    console.error('Failed to read the locale preference:', error);
  }

  localePreferenceStore.set(preference);

  const systemLocale = typeof navigator === 'undefined' ? null : navigator.language;
  const resolved = preference ? resolveLocale(preference) : resolveLocale(systemLocale);

  localeStore.set(resolved);
  return resolved;
}

/**
 * Changes the locale and persists the choice.
 *
 * @param locale - The locale to use, or `null` to follow the system again.
 * @returns The locale that is now active.
 */
export async function setLocale(locale: ZavorthLocale | null): Promise<ZavorthLocale> {
  try {
    await desktopBridge.sendIpc<void, LocalePreferencePayload>(IPC_CHANNELS.LOCALE_SET, locale);
  } catch (error) {
    console.error('Failed to persist the locale preference:', error);
  }

  localePreferenceStore.set(locale);
  const systemLocale = typeof navigator === 'undefined' ? null : navigator.language;
  const resolved = locale ? resolveLocale(locale) : resolveLocale(systemLocale);
  localeStore.set(resolved);
  return resolved;
}

/**
 * The entries the bundled catalogue does not cover for this locale.
 *
 * These are the strings the runtime is asked to translate on demand.
 */
export function missingEntries(locale: ZavorthLocale): Record<string, string> {
  const dictionary = DICTIONARIES[locale];
  const catalogue: Readonly<Record<MessageKey, string>> = EN_MESSAGES;
  const missing: Record<string, string> = {};

  for (const key of Object.keys(catalogue) as MessageKey[]) {
    if (dictionary[key] === undefined) {
      missing[key] = catalogue[key];
    }
  }

  return missing;
}

/**
 * Asks the runtime for the entries the bundled catalogue does not cover.
 *
 * The answer is merged into the overrides. A failure leaves the English
 * catalogue in place: a missing translation is never a broken screen.
 */
export async function requestMissingTranslations(): Promise<number> {
  const locale = localeStore.get();
  const entries = missingEntries(locale);
  if (Object.keys(entries).length === 0) return 0;

  try {
    const response = await desktopBridge.sendIpc<LocaleTranslateResponse, LocaleTranslateRequest>(
      IPC_CHANNELS.LOCALE_TRANSLATE,
      { locale, entries },
    );
    const translations = response?.translations ?? {};
    localeOverridesStore.set({ ...localeOverridesStore.get(), ...translations });
    return Object.keys(translations).length;
  } catch (error) {
    console.error('The runtime could not translate the missing entries:', error);
    return 0;
  }
}
