/**
 * Raw Zavorth palette, mirrored from `static.css`.
 *
 * The CSS tier is the source of truth for styling. This module exists for the
 * places where a CSS variable cannot be used: inline SVG fills, canvas
 * rendering, and charts that need numeric colour channels.
 */

export const ZAVORTH_PALETTE = {
  neutral: {
    0: '#ffffff',
    50: '#f7f9fc',
    100: '#eff2f7',
    150: '#e7ebf2',
    200: '#dee3ec',
    300: '#c9d0dd',
    400: '#a6aec0',
    500: '#838da2',
    600: '#687185',
    700: '#535c6d',
    800: '#3d4453',
    850: '#313746',
    900: '#272d3a',
    950: '#1c212c',
    1000: '#12161e',
    1100: '#0a0d12',
  },
  accent: {
    100: '#e5ebfd',
    200: '#c9d5fb',
    300: '#a3b7f6',
    400: '#7c96ee',
    500: '#5a78e2',
    600: '#435dc7',
    700: '#34489c',
    800: '#293874',
    900: '#1f2b53',
  },
  success: {
    100: '#e2f6e9',
    200: '#c3ecd2',
    300: '#96ddb2',
    400: '#63c78c',
    500: '#3eac6c',
    600: '#2c8952',
    700: '#226a3f',
    900: '#123322',
  },
  warning: {
    100: '#fdf1d9',
    200: '#f9e1b4',
    300: '#f2cb80',
    400: '#e8b253',
    500: '#d59533',
    600: '#ae7320',
    700: '#875718',
    900: '#452c0c',
  },
  danger: {
    100: '#fde6e6',
    200: '#f9c7c7',
    300: '#f1a0a0',
    400: '#e47272',
    500: '#d24f4f',
    600: '#b03a3a',
    700: '#882c2c',
    900: '#451616',
  },
  info: {
    100: '#ddf1f6',
    200: '#bde3ed',
    300: '#8ecfe0',
    400: '#5bb6cd',
    500: '#389ab5',
    600: '#287b93',
    700: '#205f72',
    900: '#0e313b',
  },
  violet: {
    100: '#ece6fb',
    200: '#d7cbf7',
    300: '#bda7ef',
    400: '#a083e3',
    500: '#8460d2',
    600: '#6849ab',
    700: '#503885',
    900: '#2a1b48',
  },
} as const;

export type ZavorthPaletteFamily = keyof typeof ZAVORTH_PALETTE;

/** Every colour family, in the order they should be offered to a chooser. */
export const ZAVORTH_PALETTE_FAMILIES = Object.keys(ZAVORTH_PALETTE) as readonly ZavorthPaletteFamily[];
