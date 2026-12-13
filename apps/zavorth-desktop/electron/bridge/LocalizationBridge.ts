import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ipcMain } from 'electron';
import { gatewayHttpBaseUrl, resolveGatewayConnectionProfile } from './gateway/ConnectionProfile.js';
import {
  IPC_CHANNELS,
  type LocalePreferencePayload,
  type LocaleTranslateRequest,
  type LocaleTranslateResponse,
} from '../../src/core/contracts/IpcContracts.js';

/**
 * Localization bridge.
 *
 * The desktop owns the locale: the operator's choice is a desktop
 * preference, and the system language is the fallback when there is none.
 *
 * The runtime owns the translations it has already produced. The desktop asks
 * for the entries that the bundled catalogue does not cover, and the runtime
 * answers from its own cache or asks a provider. A failure is not an error
 * the operator has to read: the English catalogue is the floor, and the
 * desktop keeps rendering it.
 */

const CONFIG_DIR = path.join(os.homedir(), '.zavorth');
const PREFERENCES_FILE = path.join(CONFIG_DIR, 'desktop-preferences.json');

interface DesktopPreferences {
  readonly locale?: string | undefined;
}

function readPreferences(): DesktopPreferences {
  try {
    const raw = fs.readFileSync(PREFERENCES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const locale = (parsed as { locale?: unknown }).locale;
    return typeof locale === 'string' ? { locale } : {};
  } catch {
    return {};
  }
}

/**
 * Writes the preferences to disk.
 *
 * A failure is raised, not swallowed: the renderer turns a rejected write into
 * the warning that tells the operator the choice will not survive a restart.
 * A write that fails quietly would leave the operator believing a language was
 * saved when it was not.
 *
 * @param preferences - The preferences to write.
 * @throws The failure the file system reported.
 */
function writePreferences(preferences: DesktopPreferences): void {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(PREFERENCES_FILE, JSON.stringify(preferences, null, 2), 'utf8');
  } catch (error) {
    console.error('Failed to persist the desktop preferences:', error);
    throw error;
  }
}

/**
 * Registers the localization handlers.
 *
 * @returns The disposer that removes the handlers.
 */
export function registerLocalizationBridge(): () => void {
  const handleGetLocale = (): LocalePreferencePayload => readPreferences().locale ?? null;

  const handleSetLocale = (
    _event: Electron.IpcMainInvokeEvent,
    locale: LocalePreferencePayload,
  ): LocalePreferencePayload => {
    const next = typeof locale === 'string' && locale.trim() !== '' ? locale.trim() : null;
    writePreferences({ ...readPreferences(), locale: next ?? undefined });
    if (next) {
      const profile = resolveGatewayConnectionProfile();
      const baseUrl = gatewayHttpBaseUrl(profile).replace(/\/+$/, '');
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (profile.token) headers['authorization'] = `Bearer ${profile.token}`;
      void fetch(`${baseUrl}/api/config`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ config: { language: next } }),
      }).catch(() => undefined);
    }
    return next;
  };

  const handleTranslate = async (
    _event: Electron.IpcMainInvokeEvent,
    request: LocaleTranslateRequest,
  ): Promise<LocaleTranslateResponse> => {
    const entries: Record<string, string> = {};
    for (const [key, value] of Object.entries(request.entries ?? {})) {
      if (typeof value === 'string' && value.trim() !== '') entries[key] = value;
    }

    if (Object.keys(entries).length === 0) {
      return { locale: request.locale, translations: {} };
    }

    // TODO: Get gateway port from configuration or gateway client
    // For now, use default gateway port
    const profile = resolveGatewayConnectionProfile();
    const baseUrl = (process.env.ZAVORTH_CONTROL_URL || gatewayHttpBaseUrl(profile)).replace(/\/+$/, '');
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (profile.token) {
      headers['authorization'] = `Bearer ${profile.token}`;
    }
    const response = await fetch(`${baseUrl}/api/v2/localization/strings`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ locale: request.locale, entries }),
    });

    if (!response.ok) {
      throw new Error(`The runtime refused the translation request with ${response.status}`);
    }

    const payload = (await response.json()) as {
      ok?: boolean;
      data?: { translations?: Record<string, string> };
    };

    return {
      locale: request.locale,
      translations: payload.data?.translations ?? {},
    };
  };

  ipcMain.handle(IPC_CHANNELS.LOCALE_GET, handleGetLocale);
  ipcMain.handle(IPC_CHANNELS.LOCALE_SET, handleSetLocale);
  ipcMain.handle(IPC_CHANNELS.LOCALE_TRANSLATE, handleTranslate);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.LOCALE_GET);
    ipcMain.removeHandler(IPC_CHANNELS.LOCALE_SET);
    ipcMain.removeHandler(IPC_CHANNELS.LOCALE_TRANSLATE);
  };
}
