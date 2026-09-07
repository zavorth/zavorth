export interface MascotPalette {
  readonly body: string;
  readonly bodyDark: string;
  readonly eye: string;
  readonly eyeGlow: string;
  readonly blush: string;
  readonly accent: string;
  readonly ring: string;
  readonly alertRing: string;
}

export type MascotColorScheme = 'dark' | 'light' | 'system';

export interface MascotTheme {
  readonly scheme: MascotColorScheme;
  readonly icoDarkOnLight: boolean;
}

const PALETTE_DARK: MascotPalette = {
  body: '#134e4a',
  bodyDark: '#0b2e2b',
  eye: '#a7f3d0',
  eyeGlow: '#00ffaa',
  blush: '#5eead4',
  accent: '#00e88f',
  ring: '#2dd4bf',
  alertRing: '#fbbf24',
};

const PALETTE_LIGHT: MascotPalette = {
  body: '#0d9488',
  bodyDark: '#0f766e',
  eye: '#134e4a',
  eyeGlow: '#059669',
  blush: '#f9a8d4',
  accent: '#059669',
  ring: '#14b8a6',
  alertRing: '#d97706',
};

export function mascotPaletteForScheme(scheme: MascotColorScheme, resolvedDark: boolean): MascotPalette {
  switch (scheme) {
    case 'dark':
      return PALETTE_DARK;
    case 'light':
      return PALETTE_LIGHT;
    case 'system':
    default:
      return resolvedDark ? PALETTE_DARK : PALETTE_LIGHT;
  }
}

export function resolveMascotTheme(scheme: MascotColorScheme): MascotTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { scheme, icoDarkOnLight: scheme !== 'light' };
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedDark = scheme === 'system' ? prefersDark : scheme === 'dark';
  return { scheme, icoDarkOnLight: resolvedDark };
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
