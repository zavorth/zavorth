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
  readonly voiceMuted: boolean;
}

export const DEFAULT_COMPANION_SETTINGS: CompanionSettings = Object.freeze({
  enabled: true,
  shortcut: DEFAULT_COMPANION_SHORTCUT,
  voiceMuted: false,
});

const SETTINGS_FILE_NAME = 'companion-settings.json';

export function sanitizeCompanionSettings(raw: unknown): CompanionSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_COMPANION_SETTINGS;
  }

  const patch = raw as Partial<CompanionSettings>;
  const enabled = patch.enabled !== false;
  const shortcutCandidate = typeof patch.shortcut === 'string' ? patch.shortcut.trim() : '';
  const normalized = normalizeAcceleratorChord(shortcutCandidate);
  const shortcut = normalized ?? (shortcutCandidate || DEFAULT_COMPANION_SHORTCUT);
  const voiceMuted = patch.voiceMuted === true;

  return { enabled, shortcut, voiceMuted };
}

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

export function writeCompanionSettings(userDataDir: string, settings: CompanionSettings): boolean {
  const filePath = path.join(userDataDir, SETTINGS_FILE_NAME);
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    const payload = JSON.stringify(settings, null, 2);
    fs.writeFileSync(tempPath, payload, 'utf8');
    fs.renameSync(tempPath, filePath);
    return true;
  } catch {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // A leftover temp file must never hide the failed settings write.
    }
    return false;
  }
}
