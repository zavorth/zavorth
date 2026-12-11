import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type SansFontOption = 'system' | 'inter' | 'geist' | 'ibm-plex-sans';
export type MonoFontOption =
  | 'jetbrains-mono'
  | 'fira-code'
  | 'ibm-plex-mono'
  | 'cascadia-mono'
  | 'system';
export type TerminalFontOption =
  | 'jetbrains-mono'
  | 'fira-code'
  | 'cascadia-mono'
  | 'system';

export interface TypographySettings {
  readonly sansFont: SansFontOption;
  readonly monoFont: MonoFontOption;
  readonly terminalFont: TerminalFontOption;
  readonly quietBars: boolean;
}

export const TYPOGRAPHY_STORAGE_KEY = 'zavorth.typography.settings.v1';

export const DEFAULT_TYPOGRAPHY_SETTINGS: TypographySettings = {
  sansFont: 'system',
  monoFont: 'jetbrains-mono',
  terminalFont: 'jetbrains-mono',
  quietBars: false,
};

export const SANS_FONT_STACKS: Readonly<Record<SansFontOption, string>> = {
  system:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  inter: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
  geist: '"Geist", "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
  'ibm-plex-sans': '"IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

export const MONO_FONT_STACKS: Readonly<Record<MonoFontOption, string>> = {
  'jetbrains-mono': '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'fira-code': '"Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'ibm-plex-mono': '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'cascadia-mono': '"Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  system: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

export const TERMINAL_FONT_STACKS: Readonly<Record<TerminalFontOption, string>> = {
  'jetbrains-mono': '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'fira-code': '"Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  'cascadia-mono': '"Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  system: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

function isSansFontOption(value: unknown): value is SansFontOption {
  return (
    value === 'system' ||
    value === 'inter' ||
    value === 'geist' ||
    value === 'ibm-plex-sans'
  );
}

function isMonoFontOption(value: unknown): value is MonoFontOption {
  return (
    value === 'jetbrains-mono' ||
    value === 'fira-code' ||
    value === 'ibm-plex-mono' ||
    value === 'cascadia-mono' ||
    value === 'system'
  );
}

function isTerminalFontOption(value: unknown): value is TerminalFontOption {
  return (
    value === 'jetbrains-mono' ||
    value === 'fira-code' ||
    value === 'cascadia-mono' ||
    value === 'system'
  );
}

export function readStoredTypographySettings(): TypographySettings {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return DEFAULT_TYPOGRAPHY_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(TYPOGRAPHY_STORAGE_KEY);
    if (!raw) return DEFAULT_TYPOGRAPHY_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_TYPOGRAPHY_SETTINGS;
    }
    const record = parsed as Record<string, unknown>;
    return {
      sansFont: isSansFontOption(record.sansFont)
        ? record.sansFont
        : DEFAULT_TYPOGRAPHY_SETTINGS.sansFont,
      monoFont: isMonoFontOption(record.monoFont)
        ? record.monoFont
        : DEFAULT_TYPOGRAPHY_SETTINGS.monoFont,
      terminalFont: isTerminalFontOption(record.terminalFont)
        ? record.terminalFont
        : DEFAULT_TYPOGRAPHY_SETTINGS.terminalFont,
      quietBars:
        typeof record.quietBars === 'boolean'
          ? record.quietBars
          : DEFAULT_TYPOGRAPHY_SETTINGS.quietBars,
    };
  } catch (error) {
    rendererLogger.warn('[TypographySettingsBus] Failed to read stored typography settings:', error);
    return DEFAULT_TYPOGRAPHY_SETTINGS;
  }
}

function persistTypographySettings(settings: TypographySettings): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(TYPOGRAPHY_STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    rendererLogger.warn('[TypographySettingsBus] Failed to persist typography settings:', error);
  }
}

export function applyTypographyToDocument(
  settings: TypographySettings,
  rootElement?: HTMLElement | null,
): void {
  const target =
    rootElement ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target) return;

  target.style.setProperty('--zv-font-sans', SANS_FONT_STACKS[settings.sansFont]);
  target.style.setProperty('--zv-font-mono', MONO_FONT_STACKS[settings.monoFont]);
  target.style.setProperty('--zv-font-terminal', TERMINAL_FONT_STACKS[settings.terminalFont]);
  target.setAttribute('data-zv-quiet-bars', settings.quietBars ? 'true' : 'false');
}

export const typographySettingsStore = atom<TypographySettings>(readStoredTypographySettings());

export function initializeTypographySettings(): TypographySettings {
  const stored = readStoredTypographySettings();
  typographySettingsStore.set(stored);
  applyTypographyToDocument(stored);
  return stored;
}

export function updateTypographySettings(
  patch: Partial<TypographySettings>,
): TypographySettings {
  const current = typographySettingsStore.get();
  const next: TypographySettings = {
    sansFont: patch.sansFont !== undefined ? patch.sansFont : current.sansFont,
    monoFont: patch.monoFont !== undefined ? patch.monoFont : current.monoFont,
    terminalFont: patch.terminalFont !== undefined ? patch.terminalFont : current.terminalFont,
    quietBars: patch.quietBars !== undefined ? patch.quietBars : current.quietBars,
  };
  typographySettingsStore.set(next);
  persistTypographySettings(next);
  applyTypographyToDocument(next);
  return next;
}

export function resetTypographySettings(): TypographySettings {
  typographySettingsStore.set(DEFAULT_TYPOGRAPHY_SETTINGS);
  persistTypographySettings(DEFAULT_TYPOGRAPHY_SETTINGS);
  applyTypographyToDocument(DEFAULT_TYPOGRAPHY_SETTINGS);
  return DEFAULT_TYPOGRAPHY_SETTINGS;
}

if (typeof document !== 'undefined') {
  initializeTypographySettings();
}
