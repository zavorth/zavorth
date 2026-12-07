import { atom } from 'nanostores';
import { THEME_SKINS, type ThemePaintState, type ThemeSkin } from '@zavorth/ui';
import {
  parseThemeModSpec,
  type ThemeReactionEvent,
  type ThemeModReactionKind,
  type ZavorthThemeModSpec,
} from './ThemeModContract';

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

const SKIN_DERIVED_PRESETS: readonly ThemePresetDefinition[] = THEME_SKINS.map(
  (skin: ThemeSkin) => ({
    id: skin.id,
    name: skin.id
      .split('-')
      .map((part: string) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' '),
    mode: 'dark',
    background: skin.dark.canvas,
    foreground: skin.dark.foreground,
    accent: skin.dark.accent,
  }),
);

const EXTRA_CURATED_PRESETS: readonly ThemePresetDefinition[] = [
  {
    id: 'nord-frost',
    name: 'Nord Frost',
    mode: 'dark',
    background: '#2e3440',
    foreground: '#eceff4',
    accent: '#88c0d0',
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    mode: 'dark',
    background: '#1e1e2e',
    foreground: '#cdd6f4',
    accent: '#cba6f7',
  },
  {
    id: 'emerald-obsidian',
    name: 'Emerald Obsidian',
    mode: 'dark',
    background: '#0d1512',
    foreground: '#e2f1eb',
    accent: '#10b981',
  },
  {
    id: 'solarized-dusk',
    name: 'Solarized Dusk',
    mode: 'dark',
    background: '#002b36',
    foreground: '#eee8d5',
    accent: '#2aa198',
  },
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
];

const seenPresetIds = new Set<string>(SKIN_DERIVED_PRESETS.map((p) => p.id));

export const THEME_PRESETS: readonly ThemePresetDefinition[] = [
  ...SKIN_DERIVED_PRESETS,
  ...EXTRA_CURATED_PRESETS.filter((p) => !seenPresetIds.has(p.id)),
];

const STORAGE_KEY = 'zavorth.theme.custom';
const THEME_MOD_STORAGE_KEY = 'zavorth.theme.mod';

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
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const resolvedMode = isDark ? 'dark' : 'light';
  syncDomThemeMode(root, resolvedMode);
  root.setAttribute('data-zv-theme-preset', config.preset);

  let bg = config.background;
  let fg = config.foreground;
  const accent = config.accent;

  if (config.preset !== 'custom') {
    const matchedSkin = THEME_SKINS.find((skin: ThemeSkin) => skin.id === config.preset);
    if (matchedSkin) {
      const seed = resolvedMode === 'light' ? matchedSkin.light : matchedSkin.dark;
      bg = seed.canvas;
      fg = seed.foreground;
    } else if (resolvedMode === 'light') {
      bg = config.background && config.background !== '#191918' ? config.background : '#ffffff';
      fg = config.foreground && config.foreground !== '#ecebe8' ? config.foreground : '#1f2328';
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
    (window as unknown as { __applyThemeMod?: typeof applyThemeMod }).__applyThemeMod = applyThemeMod;
    (window as unknown as { __triggerThemeReaction?: typeof triggerThemeReaction }).__triggerThemeReaction =
      triggerThemeReaction;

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

function normalizeCssColorToHex(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
    if (trimmed.length === 4) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return trimmed;
  }
  const hslBareMatch = trimmed.match(
    /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/,
  );
  const hslFnMatch = trimmed.match(
    /^hsl\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)%[,\s]+(\d+(?:\.\d+)?)%(?:\s*\/\s*[\d.%]+)?\s*\)$/i,
  );
  const hsl = hslFnMatch ?? hslBareMatch;
  if (hsl) {
    const h = ((Number(hsl[1]) % 360) + 360) % 360;
    const s = Math.max(0, Math.min(100, Number(hsl[2]))) / 100;
    const l = Math.max(0, Math.min(100, Number(hsl[3]))) / 100;
    const a = s * Math.min(l, 1 - l);
    const channel = (n: number): string => {
      const k = (n + h / 30) % 12;
      const val = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * val)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  }
  return null;
}

/**
 * Parses TweakCN / shadcn CSS custom properties (--background, --foreground, --primary/--accent)
 * into a unified Zavorth ThemePresetDefinition.
 */
export function parseCssVariablesTheme(rawCss: string): ThemePresetDefinition | null {
  if (!rawCss || !rawCss.includes('--')) return null;
  const vars = new Map<string, string>();
  const propPattern = /--([a-zA-Z0-9-]+)\s*:\s*([^;}\n]+)/g;
  let match: RegExpExecArray | null = propPattern.exec(rawCss);
  while (match !== null) {
    const key = match[1]?.toLowerCase();
    const value = match[2];
    if (key && value && !vars.has(key)) {
      vars.set(key, value);
    }
    match = propPattern.exec(rawCss);
  }

  const background =
    normalizeCssColorToHex(vars.get('background') ?? '') ??
    normalizeCssColorToHex(vars.get('zv-canvas') ?? '');
  const foreground =
    normalizeCssColorToHex(vars.get('foreground') ?? '') ??
    normalizeCssColorToHex(vars.get('zv-foreground') ?? '');
  const accent =
    normalizeCssColorToHex(vars.get('primary') ?? '') ??
    normalizeCssColorToHex(vars.get('accent') ?? '') ??
    normalizeCssColorToHex(vars.get('zv-accent') ?? '');

  if (!background && !foreground && !accent) return null;

  const resolvedBg = background ?? '#191918';
  const [r, g, b] = hexToRgb(resolvedBg);
  const bgLuminance = (r * 299 + g * 587 + b * 114) / 1000;
  const mode: 'dark' | 'light' = bgLuminance > 140 ? 'light' : 'dark';

  return {
    id: 'imported-css',
    name: 'TweakCN / CSS Import',
    mode,
    background: resolvedBg,
    foreground: foreground ?? (mode === 'light' ? '#0a0a0c' : '#ecebe8'),
    accent: accent ?? '#3b82f6',
  };
}

/** Imports either VS Code JSON or TweakCN / shadcn CSS variables and applies immediately. */
export function importThemeFromInput(rawInput: string): ThemePresetDefinition | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    return importVsCodeThemeJson(trimmed);
  }
  const preset = parseCssVariablesTheme(trimmed);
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
  return preset;
}

function readStoredThemeMod(): ZavorthThemeModSpec | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(THEME_MOD_STORAGE_KEY);
    if (!raw) return null;
    return parseThemeModSpec(JSON.parse(raw));
  } catch (err) {
    console.warn('[CustomThemeBus] Failed to read stored theme mod:', err);
    return null;
  }
}

export const activeThemeModStore = atom<ZavorthThemeModSpec | null>(readStoredThemeMod());
export const themeReactionBurstStore = atom<{
  readonly event: ThemeReactionEvent;
  readonly reaction: ThemeModReactionKind;
  readonly nonce: number;
} | null>(null);

function applyThemeModCssVars(mod: ZavorthThemeModSpec | null, resolvedMode: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!mod) {
    root.removeAttribute('data-zv-theme-mod');
    root.style.removeProperty('--zv-user-bubble-bg');
    root.style.removeProperty('--zv-assistant-area-bg');
    root.style.removeProperty('--zv-sidebar-bg');
    root.style.removeProperty('--zv-backdrop-blur');
    return;
  }
  root.setAttribute('data-zv-theme-mod', mod.id);
  const palette = resolvedMode === 'light' ? mod.palette.light ?? mod.palette.dark : mod.palette.dark ?? mod.palette.light;
  if (palette?.userBubbleBg) root.style.setProperty('--zv-user-bubble-bg', palette.userBubbleBg);
  else root.style.removeProperty('--zv-user-bubble-bg');
  if (palette?.assistantAreaBg) root.style.setProperty('--zv-assistant-area-bg', palette.assistantAreaBg);
  else root.style.removeProperty('--zv-assistant-area-bg');
  if (palette?.sidebarBg) root.style.setProperty('--zv-sidebar-bg', palette.sidebarBg);
  else root.style.removeProperty('--zv-sidebar-bg');
  root.style.setProperty('--zv-backdrop-blur', `${mod.backdrop.blurPx}px`);
}

/** Applies a declarative, Zod-validated Zavorth Theme Mod with hot reload. */
export function applyThemeMod(spec: ZavorthThemeModSpec): void {
  const validated = parseThemeModSpec(spec);
  if (!validated) return;
  activeThemeModStore.set(validated);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_MOD_STORAGE_KEY, JSON.stringify(validated));
    }
  } catch (err) {
    console.warn('[CustomThemeBus] Failed to persist theme mod:', err);
  }

  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedMode: 'dark' | 'light' =
    validated.mode === 'system' ? (prefersDark ? 'dark' : 'light') : validated.mode;
  const palette =
    resolvedMode === 'light'
      ? validated.palette.light ?? validated.palette.dark
      : validated.palette.dark ?? validated.palette.light;

  const current = customThemeStore.get();
  if (palette) {
    applyCustomTheme({
      ...current,
      preset: `mod:${validated.id}`,
      mode: validated.mode,
      background: palette.canvas,
      foreground: palette.foreground,
      accent: palette.accent,
      translucency: validated.backdrop.surfaceAlpha,
    });
  }
  applyThemeModCssVars(validated, resolvedMode);
}

/** Clears the active Theme Mod and restores normal skin tokens. */
export function clearThemeMod(): void {
  activeThemeModStore.set(null);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(THEME_MOD_STORAGE_KEY);
    }
  } catch (err) {
    console.warn('[CustomThemeBus] Failed to clear stored theme mod:', err);
  }
  applyThemeModCssVars(null, 'dark');
}

/** Emits a session-event visual reaction (confetti, shimmer, pulse, aurora-flash) if configured by the active Theme Mod. */
export function triggerThemeReaction(event: ThemeReactionEvent): boolean {
  const mod = activeThemeModStore.get();
  const reaction = mod?.reactions[event] ?? 'none';
  if (reaction === 'none') return false;
  const prevNonce = themeReactionBurstStore.get()?.nonce ?? 0;
  themeReactionBurstStore.set({
    event,
    reaction,
    nonce: prevNonce + 1,
  });
  return true;
}
