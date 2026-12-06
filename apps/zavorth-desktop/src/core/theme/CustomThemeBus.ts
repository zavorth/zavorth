import { atom } from 'nanostores';
import type { ThemePaintState } from '@zavorth/ui';

export interface CustomThemeConfig {
  readonly preset: string;
  readonly background: string;
  readonly foreground: string;
  readonly accent: string;
  readonly mode: 'dark' | 'light' | 'system';
  readonly font: string;
  readonly fontSize: string;
  readonly contrast: 'default' | 'strong';
  readonly conversationSteps: 'default' | 'verbose';
  readonly translucency?: number;
}

export interface ThemePresetDefinition {
  readonly id: string;
  readonly name: string;
  readonly mode: 'dark' | 'light';
  readonly background: string;
  readonly foreground: string;
  readonly accent: string;
}

export const THEME_PRESETS: readonly ThemePresetDefinition[] = [
  {
    id: 'default-dark',
    name: 'Default Dark',
    mode: 'dark',
    background: '#191918',
    foreground: '#ecebe8',
    accent: '#3b82f6',
  },
  {
    id: 'default-light',
    name: 'Default Light',
    mode: 'light',
    background: '#ffffff',
    foreground: '#0a0a0c',
    accent: '#2f75c3',
  },
  {
    id: 'obsidian-midnight',
    name: 'Obsidian Midnight',
    mode: 'dark',
    background: '#060809',
    foreground: '#e2e8f0',
    accent: '#00e88f',
  },
  {
    id: 'classic-azure',
    name: 'Classic Azure',
    mode: 'dark',
    background: '#0b0f19',
    foreground: '#f1f5f9',
    accent: '#38bdf8',
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    mode: 'dark',
    background: '#0a0a0f',
    foreground: '#f8fafc',
    accent: '#a855f7',
  },
  {
    id: 'warm-amber',
    name: 'Warm Amber',
    mode: 'dark',
    background: '#121214',
    foreground: '#fef3c7',
    accent: '#f59e0b',
  },
  {
    id: 'nord-frost',
    name: 'Nord Frost',
    mode: 'dark',
    background: '#2e3440',
    foreground: '#eceff4',
    accent: '#88c0d0',
  },
];

const STORAGE_KEY = 'zavorth.theme.custom';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16) || 0;
    const g = parseInt(clean[1]! + clean[1]!, 16) || 0;
    const b = parseInt(clean[2]! + clean[2]!, 16) || 0;
    return [r, g, b];
  }
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return [r, g, b];
}

function mixHex(hex1: string, hex2: string, weight: number): string {
  const [r1, g1, b1] = hexToRgb(hex1);
  const [r2, g2, b2] = hexToRgb(hex2);
  const w = Math.max(0, Math.min(1, weight));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

const DEFAULT_CONFIG: CustomThemeConfig = {
  preset: 'default-dark',
  background: '#191918',
  foreground: '#ecebe8',
  accent: '#3b82f6',
  mode: 'dark',
  font: 'Google Sans',
  fontSize: '14px',
  contrast: 'default',
  conversationSteps: 'default',
};

function readStoredConfig(): CustomThemeConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<CustomThemeConfig>;
      return { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch {
    // Ignore storage parse failure
  }
  return DEFAULT_CONFIG;
}

function syncDomThemeMode(root: HTMLElement, resolvedMode: 'dark' | 'light'): void {
  root.setAttribute('data-zv-mode', resolvedMode);
  root.classList.toggle('dark', resolvedMode === 'dark');
}

export const customThemeStore = atom<CustomThemeConfig>(readStoredConfig());

export function applyCustomTheme(config: CustomThemeConfig): void {
  customThemeStore.set(config);

  if (typeof document === 'undefined') return;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage restricted
  }

  const root = document.documentElement;
  const isDark =
    config.mode === 'dark' ||
    (config.mode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const resolvedMode = isDark ? 'dark' : 'light';
  syncDomThemeMode(root, resolvedMode);
  root.setAttribute('data-zv-theme-preset', config.preset);

  let bg = config.background;
  let fg = config.foreground;
  const accent = config.accent;

  if (config.preset !== 'custom') {
    if (resolvedMode === 'light') {
      bg = '#ffffff';
      fg = '#1f2328';
    } else {
      bg = config.background && config.background !== '#ffffff' ? config.background : '#191918';
      fg = config.foreground && config.foreground !== '#1f2328' ? config.foreground : '#ecebe8';
    }
  } else {
    const [r, g, b] = hexToRgb(bg);
    const bgLuminance = (r * 299 + g * 587 + b * 114) / 1000;
    const [fr, fgCol, fb] = hexToRgb(fg);
    const fgLuminance = (fr * 299 + fgCol * 587 + fb * 114) / 1000;
    if (bgLuminance > 140 && fgLuminance > 140) {
      fg = '#1f2328';
    } else if (bgLuminance < 100 && fgLuminance < 100) {
      fg = '#f3f4f6';
    }
  }

  // Derive contextual palette (mix from bg toward fg for warm layered depth and subtle hairlines)
  const raised = isDark ? mixHex(bg, fg, 0.05) : '#ffffff';
  const sunken = isDark ? mixHex(bg, '#000000', 0.22) : mixHex(bg, '#000000', 0.035);
  const overlay = isDark ? mixHex(bg, fg, 0.085) : '#ffffff';
  const borderSubtle = isDark ? mixHex(bg, fg, 0.065) : mixHex(bg, fg, 0.07);
  const borderDefault = isDark ? mixHex(bg, fg, 0.11) : mixHex(bg, fg, 0.12);
  const borderStrong = isDark ? mixHex(bg, fg, 0.20) : mixHex(bg, fg, 0.22);
  const mutedText = mixHex(fg, bg, 0.48);
  const accentHover = isDark ? mixHex(accent, '#ffffff', 0.15) : mixHex(accent, '#000000', 0.15);
  const accentSoft = isDark ? mixHex(bg, accent, 0.22) : mixHex(bg, accent, 0.12);
  const textAccent = isDark ? mixHex(accent, '#ffffff', 0.35) : mixHex(accent, '#000000', 0.20);

  const style = root.style;

  // 1. Core Canvas & Global Surfaces
  style.setProperty('--zv-canvas-bg', bg);
  style.setProperty('--zv-canvas', bg);
  style.setProperty('--zv-raised', raised);
  style.setProperty('--zv-sunken', sunken);
  style.setProperty('--zv-overlay', overlay);
  style.setProperty('--zv-line', borderDefault);
  const clampedAlpha =
    typeof config.translucency === 'number' && Number.isFinite(config.translucency)
      ? Math.max(0.6, Math.min(1, config.translucency))
      : 1;
  style.setProperty('--zv-surface-alpha', String(clampedAlpha));

  // 2. Core Text & Contrast
  style.setProperty('--zv-canvas-text-primary', fg);
  style.setProperty('--zv-foreground', fg);
  style.setProperty('--zv-muted', mutedText);

  // 3. Core Accent & Branding
  style.setProperty('--zv-accent-solid', accent);
  style.setProperty('--zv-accent', accent);
  style.setProperty('--zv-accent-hover', accentHover);
  style.setProperty('--zv-accent-soft', accentSoft);

  // 4. Token Alias & Skin Tier (Universal Coverage)
  style.setProperty('--zv-skin-surface-canvas', bg);
  style.setProperty('--zv-skin-surface-raised', raised);
  style.setProperty('--zv-skin-surface-sunken', sunken);
  style.setProperty('--zv-skin-surface-overlay', overlay);
  style.setProperty('--zv-skin-surface-code', sunken);
  style.setProperty('--zv-skin-text-primary', fg);
  style.setProperty('--zv-skin-text-secondary', mixHex(fg, bg, 0.25));
  style.setProperty('--zv-skin-text-muted', mutedText);
  style.setProperty('--zv-skin-border-subtle', borderSubtle);
  style.setProperty('--zv-skin-border-default', borderDefault);
  style.setProperty('--zv-skin-border-strong', borderStrong);
  style.setProperty('--zv-skin-accent-solid', accent);
  style.setProperty('--zv-skin-accent-hover', accentHover);
  style.setProperty('--zv-skin-accent-soft', accentSoft);
  style.setProperty('--zv-skin-accent-contrast', isDark ? '#ffffff' : '#0a0a0c');

  // Direct alias bindings for Tailwind classes
  const hoverSurface = isDark ? mixHex(bg, fg, 0.08) : mixHex(bg, '#000000', 0.05);
  style.setProperty('--zv-alias-surface-canvas', bg);
  style.setProperty('--zv-alias-surface-raised', raised);
  style.setProperty('--zv-alias-surface-sunken', sunken);
  style.setProperty('--zv-alias-surface-overlay', overlay);
  style.setProperty('--zv-alias-surface-code', sunken);
  style.setProperty('--zv-alias-surface-hover', hoverSurface);
  style.setProperty('--zv-alias-text-primary', fg);
  style.setProperty('--zv-alias-text-secondary', mixHex(fg, bg, 0.25));
  style.setProperty('--zv-alias-text-muted', mutedText);
  style.setProperty('--zv-alias-border-subtle', borderSubtle);
  style.setProperty('--zv-alias-border-default', borderDefault);
  style.setProperty('--zv-alias-border-strong', borderStrong);
  style.setProperty('--zv-alias-accent-solid', accent);
  style.setProperty('--zv-alias-accent-hover', accentHover);
  style.setProperty('--zv-alias-accent-soft', accentSoft);
  style.setProperty('--zv-alias-text-accent', textAccent);
  style.setProperty('--zv-alias-accent-contrast', isDark ? '#ffffff' : '#0a0a0c');

  // 5. Typography Preferences
  const fontFam =
    config.font === 'Inter'
      ? "'Inter', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', sans-serif"
      : config.font === 'Google Sans'
      ? '"Google Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
      : config.font === 'JetBrains Mono'
      ? '"JetBrains Mono", Consolas, monospace'
      : config.font === 'Fira Code'
      ? '"Fira Code", monospace'
      : "'Inter', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', sans-serif";

  style.setProperty('--zv-font-sans', fontFam);
  style.setProperty('--zv-font-size-base', config.fontSize);
}

export function setCustomPreset(presetId: string): void {
  const found = THEME_PRESETS.find((p) => p.id === presetId);
  if (!found) return;
  const current = customThemeStore.get();
  applyCustomTheme({
    ...current,
    preset: found.id,
    mode: found.mode,
    background: found.background,
    foreground: found.foreground,
    accent: found.accent,
  });
}

export function setCustomColor(
  role: 'background' | 'foreground' | 'accent',
  hexColor: string,
): void {
  const current = customThemeStore.get();
  applyCustomTheme({
    ...current,
    preset: 'custom',
    [role]: hexColor,
  });
}

export function setDisplayPreference<K extends keyof CustomThemeConfig>(
  key: K,
  value: CustomThemeConfig[K],
): void {
  const current = customThemeStore.get();
  applyCustomTheme({
    ...current,
    [key]: value,
  });
}

let themeListenersBound = false;

export function initializeCustomTheme(): void {
  const config = readStoredConfig();
  applyCustomTheme(config);

  if (typeof window !== 'undefined') {
    (window as unknown as { __setCustomColor?: typeof setCustomColor }).__setCustomColor = setCustomColor;
    (window as unknown as { __setCustomPreset?: typeof setCustomPreset }).__setCustomPreset = setCustomPreset;
    (window as unknown as { __applyCustomTheme?: typeof applyCustomTheme }).__applyCustomTheme = applyCustomTheme;

    if (!themeListenersBound) {
      themeListenersBound = true;

      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && e.newValue) {
          try {
            const updated = JSON.parse(e.newValue) as CustomThemeConfig;
            applyCustomTheme(updated);
          } catch (error) {
            console.warn('[CustomThemeBus] Failed to parse theme update from storage:', error);
          }
        }
      });

      if (typeof window.matchMedia === 'function') {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleSystemPreferenceChange = () => {
          const current = customThemeStore.get();
          if (current.mode === 'system') {
            applyCustomTheme(current);
          }
        };
        mediaQuery.addEventListener('change', handleSystemPreferenceChange);
      }
    }
  }
}

/**
 * Reactively syncs theme changes from ThemeProvider / ThemePicker into CustomThemeBus.
 */
export function syncThemeWithUi(state: ThemePaintState): void {
  const current = customThemeStore.get();
  const seed = state.resolvedMode === 'dark' ? state.skin.dark : state.skin.light;
  const updated: CustomThemeConfig = {
    ...current,
    preset: state.skin.id,
    mode: state.mode,
    background: seed.canvas,
    foreground: seed.foreground,
    accent: seed.stroke,
  };
  customThemeStore.set(updated);
  applyCustomTheme(updated);
}

/**
 * Parses a VS Code color theme JSON string into a Zavorth ThemePresetDefinition.
 */
export function parseVsCodeThemeJson(rawJson: string): ThemePresetDefinition | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    console.warn('[CustomThemeBus] Invalid VS Code theme JSON:', err);
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const record = parsed as Record<string, unknown>;
  const colors =
    record.colors && typeof record.colors === 'object'
      ? (record.colors as Record<string, unknown>)
      : {};
  const rawType = typeof record.type === 'string' ? record.type.toLowerCase() : 'dark';
  const mode: 'dark' | 'light' = rawType === 'light' ? 'light' : 'dark';
  const bg =
    typeof colors['editor.background'] === 'string'
      ? colors['editor.background']
      : mode === 'dark'
        ? '#191918'
        : '#ffffff';
  const fg =
    typeof colors['editor.foreground'] === 'string'
      ? colors['editor.foreground']
      : mode === 'dark'
        ? '#ecebe8'
        : '#0a0a0c';
  const accent =
    (typeof colors['button.background'] === 'string' && colors['button.background']) ||
    (typeof colors['textLink.foreground'] === 'string' && colors['textLink.foreground']) ||
    (typeof colors['focusBorder'] === 'string' && colors['focusBorder']) ||
    '#3b82f6';
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'VS Code Import';

  return {
    id: `vscode-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom'}`,
    name,
    mode,
    background: bg,
    foreground: fg,
    accent,
  };
}

/** Imports and immediately applies a VS Code theme JSON payload. */
export function importVsCodeThemeJson(rawJson: string): ThemePresetDefinition | null {
  const preset = parseVsCodeThemeJson(rawJson);
  if (!preset) return null;
  const current = customThemeStore.get();
  const updated: CustomThemeConfig = {
    ...current,
    preset: preset.id,
    mode: preset.mode,
    background: preset.background,
    foreground: preset.foreground,
    accent: preset.accent,
  };
  customThemeStore.set(updated);
  applyCustomTheme(updated);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn('[CustomThemeBus] Failed to persist imported VS Code theme:', err);
  }
  return preset;
}
