import * as fs from 'fs';
import * as path from 'path';
import { config } from '../../shared/config/index.js';

export type ZavorthUserSettings = {
  theme: string;
  animationsEnabled: boolean;
};

const SETTINGS_DIR = path.resolve(config.projectRoot, 'data', 'runtime');
const SETTINGS_FILE = path.join(SETTINGS_DIR, 'zavorth-user-settings.json');

const DEFAULTS: ZavorthUserSettings = {
  theme: 'zavorth-brand',
  animationsEnabled: true,
};

let cachedSettings: ZavorthUserSettings | null = null;

function ensureDir(): void {
  if (!fs.existsSync(SETTINGS_DIR)) {
    fs.mkdirSync(SETTINGS_DIR, { recursive: true });
  }
}

function readSettingsRaw(): ZavorthUserSettings {
  ensureDir();
  if (!fs.existsSync(SETTINGS_FILE)) {
    return { ...DEFAULTS };
  }
  try {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return { ...DEFAULTS, ...parsed };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getZavorthSettings(forceFresh = false): ZavorthUserSettings {
  if (!cachedSettings || forceFresh) {
    cachedSettings = readSettingsRaw();
  }
  return cachedSettings;
}

export function setZavorthTheme(theme: string): void {
  const settings = getZavorthSettings(true);
  settings.theme = theme;
  cachedSettings = settings;
  ensureDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
}

export function setZavorthAnimationsEnabled(enabled: boolean): void {
  const settings = getZavorthSettings(true);
  settings.animationsEnabled = enabled;
  cachedSettings = settings;
  ensureDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
}

export function toggleZavorthAnimations(): boolean {
  const settings = getZavorthSettings(true);
  const next = !settings.animationsEnabled;
  setZavorthAnimationsEnabled(next);
  return next;
}