/**
 * Vendored copy of mascot-palette.ts from apps/zavorth-control-vite-shell/src/components/companion
 * (source of truth). Keep pose/motion/geometry changes in sync between both apps.
 */
export interface MascotPalette {
  readonly body: string;
  readonly bodyDark: string;
  readonly eye: string;
  readonly eyeGlow: string;
  readonly propAccent: string;
  readonly propWarning: string;
  readonly propLight: string;
  readonly propShadow: string;
}

export type MascotColorScheme = 'dark' | 'light' | 'system';
export type MascotPaletteKey = 'zavorth' | 'cyber' | 'violet' | 'amber';

const zavorth: MascotPalette = {
  body: '#3F7A42',
  bodyDark: '#2A5E2F',
  eye: '#050810',
  eyeGlow: 'rgba(62, 207, 100, 0.4)',
  propAccent: '#38bdf8',
  propWarning: '#f59e0b',
  propLight: '#facc15',
  propShadow: '#0d1a10',
};

const cyber: MascotPalette = {
  body: '#06b6d4',
  bodyDark: '#06b6d4',
  eye: '#082f49',
  eyeGlow: 'rgba(6, 182, 212, 0.35)',
  propAccent: '#a855f7',
  propWarning: '#f97316',
  propLight: '#38bdf8',
  propShadow: '#090d16',
};

const violet: MascotPalette = {
  body: '#a855f7',
  bodyDark: '#a855f7',
  eye: '#1e1b4b',
  eyeGlow: 'rgba(168, 85, 247, 0.35)',
  propAccent: '#34d399',
  propWarning: '#f59e0b',
  propLight: '#e879f9',
  propShadow: '#090d16',
};

const amber: MascotPalette = {
  body: '#f59e0b',
  bodyDark: '#f59e0b',
  eye: '#1c1917',
  eyeGlow: 'rgba(245, 158, 11, 0.35)',
  propAccent: '#06b6d4',
  propWarning: '#ef4444',
  propLight: '#fbbf24',
  propShadow: '#090d16',
};

const PALETTES: Record<MascotPaletteKey, MascotPalette> = { zavorth, cyber, violet, amber };

export function mascotPaletteByKey(key: string | null | undefined): MascotPalette {
  if (key && key in PALETTES) {
    return PALETTES[key as MascotPaletteKey];
  }
  return zavorth;
}

export function mascotPaletteForScheme(scheme: MascotColorScheme, paletteKey?: string | null): MascotPalette {
  void scheme;
  return mascotPaletteByKey(paletteKey);
}

export function resolveMascotSchemeDark(scheme: MascotColorScheme): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return scheme !== 'light';
  }
  if (scheme === 'dark') return true;
  if (scheme === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function watchColorScheme(
  scheme: MascotColorScheme,
  onChange: (resolvedDark: boolean) => void,
): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  if (scheme !== 'system') {
    onChange(scheme === 'dark');
    return () => undefined;
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (event: MediaQueryListEvent) => onChange(event.matches);
  media.addEventListener('change', listener);
  onChange(media.matches);
  return () => media.removeEventListener('change', listener);
}
