import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFAULT_COMPANION_SHORTCUT,
  normalizeAcceleratorChord,
} from './companion-shortcut.js';

export { DEFAULT_COMPANION_SHORTCUT, normalizeAcceleratorChord };

export interface CompanionSettings {
  readonly enabled: boolean;
  readonly shortcut: string;
}

export const DEFAULT_COMPANION_SETTINGS: CompanionSettings = Object.freeze({
  enabled: true,
  shortcut: DEFAULT_COMPANION_SHORTCUT,
});

const SETTINGS_FILE_NAME = 'companion-settings.json';

/**
 * Sanitizes partial input into a guaranteed valid CompanionSettings object.
 */
export function sanitizeCompanionSettings(raw: unknown): CompanionSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_COMPANION_SETTINGS;
  }

  const patch = raw as Partial<CompanionSettings>;
  const enabled = patch.enabled !== false;
  const shortcutCandidate = typeof patch.shortcut === 'string' ? patch.shortcut.trim() : '';
  const normalized = normalizeAcceleratorChord(shortcutCandidate);
  const shortcut = normalized ?? (shortcutCandidate || DEFAULT_COMPANION_SHORTCUT);

  return { enabled, shortcut };
}

/**
 * Reads persisted companion settings from the application user data directory.
 */
export function readCompanionSettings(userDataDir: string): CompanionSettings {
  const filePath = path.join(userDataDir, SETTINGS_FILE_NAME);
  try {
    if (!fs.existsSync(filePath)) {
      return DEFAULT_COMPANION_SETTINGS;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return sanitizeCompanionSettings(parsed);
  } catch {
    return DEFAULT_COMPANION_SETTINGS;
  }
}

/**
 * Persists companion settings atomically to disk.
 */
export function writeCompanionSettings(userDataDir: string, settings: CompanionSettings): boolean {
  const filePath = path.join(userDataDir, SETTINGS_FILE_NAME);
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    const payload = JSON.stringify(settings, null, 2);
    fs.writeFileSync(filePath, payload, 'utf8');
    return true;
  } catch {
    return false;
  }
}
