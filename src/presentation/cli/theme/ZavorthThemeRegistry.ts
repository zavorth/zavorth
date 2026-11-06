import { getZavorthSettings, setZavorthTheme } from '../ZavorthSettingsService.js';

export type ZavorthCliTheme = {
  id: string;
  name: string;
  description: string;
  dark: boolean;
  colors: {
    brand: string;
    brandBright: string;
    info: string;
    success: string;
    warning: string;
    danger: string;
    muted: string;
    accent: string;
  };
};

const RESET = '\u001b[0m';

function rgb(r: number, g: number, b: number): string {
  return `\u001b[38;2;${r};${g};${b}m`;
}

function makeTheme(def: {
  id: string;
  name: string;
  description: string;
  dark: boolean;
  brand: [number, number, number];
  brandBright: [number, number, number];
  info: [number, number, number];
  success: [number, number, number];
  warning: [number, number, number];
  danger: [number, number, number];
  muted: [number, number, number];
  accent: [number, number, number];
}): ZavorthCliTheme {
  return {
    id: def.id,
    name: def.name,
    description: def.description,
    dark: def.dark,
    colors: {
      brand: rgb(...def.brand),
      brandBright: rgb(...def.brandBright),
      info: rgb(...def.info),
      success: rgb(...def.success),
      warning: rgb(...def.warning),
      danger: rgb(...def.danger),
      muted: rgb(...def.muted),
      accent: rgb(...def.accent),
    },
  };
}

export const ZAVORTH_CLI_THEMES: ZavorthCliTheme[] = [
  makeTheme({
    id: 'zavorth-brand',
    name: 'Zavorth Brand',
    description: 'Signature Zavorth green (#00e88f), dark-friendly',
    dark: true,
    brand: [0, 232, 143],
    brandBright: [52, 255, 180],
    info: [6, 182, 212],
    success: [16, 185, 129],
    warning: [245, 158, 11],
    danger: [239, 68, 68],
    muted: [120, 128, 134],
    accent: [52, 255, 180],
  }),
  makeTheme({
    id: 'ocean',
    name: 'Ocean',
    description: 'Deep blue tones with cyan accents',
    dark: true,
    brand: [56, 189, 248],
    brandBright: [125, 211, 252],
    info: [34, 211, 238],
    success: [74, 222, 128],
    warning: [251, 191, 36],
    danger: [248, 113, 113],
    muted: [100, 116, 139],
    accent: [125, 211, 252],
  }),
  makeTheme({
    id: 'ember',
    name: 'Ember',
    description: 'Warm orange-red tones',
    dark: true,
    brand: [251, 146, 60],
    brandBright: [253, 186, 116],
    info: [96, 165, 250],
    success: [134, 239, 172],
    warning: [252, 211, 77],
    danger: [239, 68, 68],
    muted: [120, 113, 108],
    accent: [253, 186, 116],
  }),
  makeTheme({
    id: 'violet',
    name: 'Violet',
    description: 'Purple and magenta accents',
    dark: true,
    brand: [167, 139, 250],
    brandBright: [196, 181, 253],
    info: [56, 189, 248],
    success: [74, 222, 128],
    warning: [251, 191, 36],
    danger: [248, 113, 113],
    muted: [135, 125, 150],
    accent: [232, 121, 249],
  }),
  makeTheme({
    id: 'monochrome',
    name: 'Monochrome',
    description: 'Pure grayscale, no hue dependencies',
    dark: true,
    brand: [226, 232, 240],
    brandBright: [241, 245, 249],
    info: [203, 213, 225],
    success: [148, 163, 184],
    warning: [176, 183, 194],
    danger: [248, 113, 113],
    muted: [100, 116, 134],
    accent: [241, 245, 249],
  }),
  makeTheme({
    id: 'daylight',
    name: 'Daylight',
    description: 'Light theme for bright terminals',
    dark: false,
    brand: [5, 150, 105],
    brandBright: [16, 185, 129],
    info: [2, 132, 199],
    success: [22, 163, 74],
    warning: [217, 119, 6],
    danger: [220, 38, 38],
    muted: [100, 116, 139],
    accent: [13, 148, 136],
  }),
];

export const DEFAULT_THEME_ID = 'zavorth-brand';

export function listZavorthCliThemes(): ZavorthCliTheme[] {
  return ZAVORTH_CLI_THEMES;
}

export function getActiveZavorthCliTheme(): ZavorthCliTheme {
  const settings = getZavorthSettings();
  const found = ZAVORTH_CLI_THEMES.find((t) => t.id === settings.theme);
  return found || ZAVORTH_CLI_THEMES[0];
}

export function applyZavorthCliTheme(themeId: string): ZavorthCliTheme | null {
  const theme = ZAVORTH_CLI_THEMES.find((t) => t.id === themeId);
  if (!theme) return null;
  setZavorthTheme(themeId);
  return theme;
}

export function paintWithTheme(theme: ZavorthCliTheme, tone: 'brand' | 'brandBright' | 'info' | 'success' | 'warning' | 'danger' | 'muted' | 'accent', text: string): string {
  return `${theme.colors[tone]}${text}${RESET}`;
}