/**
 * Built-in desktop themes. Names match the CLI skins / dashboard presets.
 * Add new themes here — no code changes needed elsewhere.
 *
 * The palette-bearing skins (classic, catppuccin, everforest, solarized) are forks
 * of their VS Code originals, converted by `buildThemeFromMarketplace` (see
 * ./install.ts) from the extensions below — the same path a Marketplace import
 * takes, so each is identical to installing the extension by hand and costs the
 * user neither the download nor the install step.
 *
 *   classic    ← github.github-vscode-theme   (Light Default / Dark Default)
 *   catppuccin ← Catppuccin.catppuccin-vsc    (Latte / Mocha)
 *   everforest ← sainnhe.everforest
 *   solarized  ← ryanolsonx.solarized
 *
 * Re-convert marketplace forks from the upstream extension rather than
 * hand-editing hexes; hand edits drift from upstream silently and can't be
 * re-derived. `classic-alt` is first-party — do not re-derive it from GitHub.
 */

import { THEME_PRESET_PALETTES } from '@zavorth/shared'

import type { DesktopTheme, DesktopThemeTypography } from './types'

// Color-emoji fonts to append to every stack as a last resort. None of the UI
// text/mono fonts carry emoji glyphs, so without this emoji render as tofu
// boxes on platforms whose default text font lacks them.
// Covers macOS, Windows, Linux, plus the `emoji` generic for anything else.
export const EMOJI_FALLBACK = '"Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji", emoji'

const SYSTEM_SANS =
  '"Segoe WPC", "Segoe UI", -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif, ' +
  EMOJI_FALLBACK

const SYSTEM_MONO = 'Menlo, Monaco, "SF Mono", "Courier Prime", monospace, ' + EMOJI_FALLBACK

export const DEFAULT_TYPOGRAPHY: DesktopThemeTypography = { fontSans: SYSTEM_SANS, fontMono: SYSTEM_MONO }

/**
 * GitHub — the upstream palette, unmodified.
 *
 * `classic` is a variation of this with its own accent, so shipping both keeps the
 * original available on its own terms instead of only existing as the thing
 * classic diverged from. Everything but the accent family is identical between
 * them; separate presets are what let the accent move without silently
 * redefining what "GitHub" means.
 */
export const githubTheme: DesktopTheme = {
  name: 'github',
  label: 'GitHub',
  description: 'GitHub Light Default and Dark Default',
  ...THEME_PRESET_PALETTES.github,
  typography: {
    fontSans: SYSTEM_SANS,
    fontMono: SYSTEM_MONO,
    fontUrl: 'https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&display=swap'
  },
  terminal: {
    foreground: '#1f2328',
    black: '#24292f',
    red: '#cf222e',
    green: '#116329',
    yellow: '#4d2d00',
    blue: '#0969da',
    magenta: '#8250df',
    cyan: '#1b7c83',
    white: '#6e7781',
    brightBlack: '#57606a',
    brightRed: '#a40e26',
    brightGreen: '#1a7f37',
    brightYellow: '#633c01',
    brightBlue: '#218bff',
    brightMagenta: '#a475f9',
    brightCyan: '#3192aa',
    brightWhite: '#8c959f'
  },
  darkTerminal: {
    foreground: '#e6edf3',
    black: '#484f58',
    red: '#ff7b72',
    green: '#3fb950',
    yellow: '#d29922',
    blue: '#58a6ff',
    magenta: '#bc8cff',
    cyan: '#39c5cf',
    white: '#b1bac4',
    brightBlack: '#6e7681',
    brightRed: '#ffa198',
    brightGreen: '#56d364',
    brightYellow: '#e3b341',
    brightBlue: '#79c0ff',
    brightMagenta: '#d2a8ff',
    brightCyan: '#56d4dd',
    brightWhite: '#ffffff'
  }
}

/** Catppuccin — Latte in light, Mocha in dark (Catppuccin.catppuccin-vsc). */

/**
 * Zavorth — the canonical Zavorth desktop identity: deep void dark with
 * Zavorth Green (#00e88f) accent.
 */
export const zavorthTheme: DesktopTheme = {
  name: 'zavorth',
  label: 'Zavorth',
  description: 'Obsidian Velvet with native system accent',
  ...(THEME_PRESET_PALETTES as any).zavorth,
  typography: {
    fontSans: SYSTEM_SANS,
    fontMono: SYSTEM_MONO,
    fontUrl: 'https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&display=swap'
  },
  terminal: {
    foreground: '#15201b',
    black: '#24292f',
    red: '#cf222e',
    green: '#00b870',
    yellow: '#4d2d00',
    blue: '#0969da',
    magenta: '#8250df',
    cyan: '#1b7c83',
    white: '#6e7781',
    brightBlack: '#57606a',
    brightRed: '#a40e26',
    brightGreen: '#1a7f37',
    brightYellow: '#633c01',
    brightBlue: '#218bff',
    brightMagenta: '#a475f9',
    brightCyan: '#3192aa',
    brightWhite: '#8c959f'
  },
  darkTerminal: {
    foreground: '#e6edf3',
    black: '#0c1012',
    red: '#ff7b72',
    green: '#00e88f',
    yellow: '#d29922',
    blue: '#58a6ff',
    magenta: '#bc8cff',
    cyan: '#39c5cf',
    white: '#b1bac4',
    brightBlack: '#1b2621',
    brightRed: '#ffa198',
    brightGreen: '#5ef0b5',
    brightYellow: '#e3b341',
    brightBlue: '#79c0ff',
    brightMagenta: '#d2a8ff',
    brightCyan: '#56d4dd',
    brightWhite: '#ffffff'
  }
}

/**
 * Classic — legacy desktop preset: GitHub chrome carrying classic
 * blue. Forked from github.github-vscode-theme (Light Default / Dark Default),
 * with only the accent family re-seeded; every neutral is upstream's.
 *
 * Two seeds, one blue. `#0053FD` is the accent color and reads at 5.4:1 on the
 * light sidebar, but only 3.6:1 on the near-black dark one — so dark carries
 * `#4a84fe`, the same hue (263°) lifted to clear AA at 5.9:1. The soft
 * surfaces below are mixed from those seeds in OKLab, which is what keeps a
 * saturated blue from drifting violet on its way to white.
 */
export const classicTheme: DesktopTheme = {
  name: 'classic',
  label: 'Classic',
  description: 'GitHub chrome, classic blue accent',
  ...THEME_PRESET_PALETTES.classic,
  typography: {
    fontSans: SYSTEM_SANS,
    fontMono: SYSTEM_MONO,
    fontUrl: 'https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&display=swap'
  },
  terminal: {
    foreground: '#1f2328',
    black: '#24292f',
    red: '#cf222e',
    green: '#116329',
    yellow: '#4d2d00',
    blue: '#0969da',
    magenta: '#8250df',
    cyan: '#1b7c83',
    white: '#6e7781',
    brightBlack: '#57606a',
    brightRed: '#a40e26',
    brightGreen: '#1a7f37',
    brightYellow: '#633c01',
    brightBlue: '#218bff',
    brightMagenta: '#a475f9',
    brightCyan: '#3192aa',
    brightWhite: '#8c959f'
  },
  darkTerminal: {
    foreground: '#e6edf3',
    black: '#484f58',
    red: '#ff7b72',
    green: '#3fb950',
    yellow: '#d29922',
    blue: '#58a6ff',
    magenta: '#bc8cff',
    cyan: '#39c5cf',
    white: '#b1bac4',
    brightBlack: '#6e7681',
    brightRed: '#ffa198',
    brightGreen: '#56d364',
    brightYellow: '#e3b341',
    brightBlue: '#79c0ff',
    brightMagenta: '#d2a8ff',
    brightCyan: '#56d4dd',
    brightWhite: '#ffffff'
  }
}

/** Catppuccin — Latte in light, Mocha in dark (Catppuccin.catppuccin-vsc). */
export const catppuccinTheme: DesktopTheme = {
  name: 'catppuccin',
  label: 'Catppuccin',
  description: 'Soothing pastels — Latte and Mocha',
  ...THEME_PRESET_PALETTES.catppuccin,
  terminal: {
    foreground: '#4c4f69',
    cursor: '#dc8a78',
    selectionBackground: '#acb0be',
    black: '#5c5f77',
    red: '#d20f39',
    green: '#40a02b',
    yellow: '#df8e1d',
    blue: '#1e66f5',
    magenta: '#ea76cb',
    cyan: '#179299',
    white: '#acb0be',
    brightBlack: '#6c6f85',
    brightRed: '#de293e',
    brightGreen: '#49af3d',
    brightYellow: '#eea02d',
    brightBlue: '#456eff',
    brightMagenta: '#fe85d8',
    brightCyan: '#2d9fa8',
    brightWhite: '#bcc0cc'
  },
  darkTerminal: {
    foreground: '#cdd6f4',
    cursor: '#f5e0dc',
    selectionBackground: '#585b70',
    black: '#45475a',
    red: '#f38ba8',
    green: '#a6e3a1',
    yellow: '#f9e2af',
    blue: '#89b4fa',
    magenta: '#f5c2e7',
    cyan: '#94e2d5',
    white: '#a6adc8',
    brightBlack: '#585b70',
    brightRed: '#f37799',
    brightGreen: '#89d88b',
    brightYellow: '#ebd391',
    brightBlue: '#74a8fc',
    brightMagenta: '#f2aede',
    brightCyan: '#6bd7ca',
    brightWhite: '#bac2de'
  }
}

/** Everforest — warm, low-contrast forest greens (sainnhe.everforest). */
export const everforestTheme: DesktopTheme = {
  name: 'everforest',
  label: 'Everforest',
  description: 'Warm, low-contrast forest greens',
  ...THEME_PRESET_PALETTES.everforest,
  terminal: {
    foreground: '#5c6a72',
    cursor: '#5c6a72',
    black: '#5c6a72',
    red: '#f85552',
    green: '#8da101',
    yellow: '#dfa000',
    blue: '#3a94c5',
    magenta: '#df69ba',
    cyan: '#35a77c',
    white: '#939f91',
    brightBlack: '#5c6a72',
    brightRed: '#f85552',
    brightGreen: '#8da101',
    brightYellow: '#dfa000',
    brightBlue: '#3a94c5',
    brightMagenta: '#df69ba',
    brightCyan: '#35a77c',
    brightWhite: '#f4f0d9'
  },
  darkTerminal: {
    foreground: '#d3c6aa',
    cursor: '#d3c6aa',
    black: '#343f44',
    red: '#e67e80',
    green: '#a7c080',
    yellow: '#dbbc7f',
    blue: '#7fbbb3',
    magenta: '#d699b6',
    cyan: '#83c092',
    white: '#d3c6aa',
    brightBlack: '#859289',
    brightRed: '#e67e80',
    brightGreen: '#a7c080',
    brightYellow: '#dbbc7f',
    brightBlue: '#7fbbb3',
    brightMagenta: '#d699b6',
    brightCyan: '#83c092',
    brightWhite: '#d3c6aa'
  }
}

/** Solarized — Ethan Schoonover's fixed-contrast pair (ryanolsonx.solarized). */
export const solarizedTheme: DesktopTheme = {
  name: 'solarized',
  label: 'Solarized',
  description: 'Fixed-contrast light and dark',
  ...THEME_PRESET_PALETTES.solarized,
  terminal: {
    foreground: '#657b83',
    black: '#657b83',
    red: '#dc322f',
    green: '#859900',
    yellow: '#b58900',
    blue: '#268bd2',
    magenta: '#d33682',
    cyan: '#2aa198',
    white: '#eee8d5',
    brightBlack: '#657b83',
    brightRed: '#cb4b16',
    brightGreen: '#859900',
    brightYellow: '#657b83',
    brightBlue: '#839496',
    brightMagenta: '#6c71c4',
    brightCyan: '#93a1a1',
    brightWhite: '#eee8d5'
  },
  darkTerminal: {
    foreground: '#839496',
    cursor: '#ffffff',
    selectionBackground: '#ffffff40',
    black: '#14181d',
    red: '#dc322f',
    green: '#859900',
    yellow: '#b58900',
    blue: '#268bd2',
    magenta: '#d33682',
    cyan: '#2aa198',
    white: '#e5e5e5',
    brightBlack: '#676767',
    brightRed: '#dc322f',
    brightGreen: '#859900',
    brightYellow: '#b58900',
    brightBlue: '#268bd2',
    brightMagenta: '#d33682',
    brightCyan: '#2aa198',
    brightWhite: '#e5e5e5'
  }
}

/**
 * Classic Alt — the hand-authored legacy palette from before the GitHub fork. Light is
 * glass neutrals with brand blue; dark is cream on mission-blue.
 */
export const classicAltTheme: DesktopTheme = {
  name: 'classic-alt',
  label: 'Classic Alt',
  description: 'Glass neutrals, cream on mission-blue',
  ...THEME_PRESET_PALETTES['classic-alt'],
  typography: {
    fontSans: SYSTEM_SANS,
    fontMono: SYSTEM_MONO,
    fontUrl: 'https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&display=swap'
  }
}

/**
 * Midnight — deep blue-violet, near-monotone. Dark only: it has no light
 * palette because the whole idea is the dark end of the spectrum.
 */
export const midnightTheme: DesktopTheme = {
  name: 'midnight',
  label: 'Midnight',
  description: 'Deep blue-violet with cool accents',
  ...THEME_PRESET_PALETTES.midnight,
  typography: {
    fontMono: `"JetBrains Mono", ${SYSTEM_MONO}`,
    fontUrl: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&display=swap'
  }
}

export const emberTheme: DesktopTheme = {
  name: 'ember',
  label: 'Ember',
  description: 'Warm crimson and bronze — forge vibes',
  ...THEME_PRESET_PALETTES.ember,
  typography: {
    fontMono: `"IBM Plex Mono", ${SYSTEM_MONO}`,
    fontUrl: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;700&display=swap'
  }
}

/** Clean grayscale. Matches the CLI mono skin and dashboard mono theme. */
export const monoTheme: DesktopTheme = {
  name: 'mono',
  label: 'Mono',
  description: 'Clean grayscale — minimal and focused',
  ...THEME_PRESET_PALETTES.mono
}

/** Neon green on black. Matches the CLI cyberpunk skin and dashboard theme. */
export const cyberpunkTheme: DesktopTheme = {
  name: 'cyberpunk',
  label: 'Cyberpunk',
  description: 'Neon green on black — matrix terminal',
  ...THEME_PRESET_PALETTES.cyberpunk,
  typography: {
    fontMono: `"Courier New", Courier, monospace, ${EMOJI_FALLBACK}`,
    fontSans: `"Courier New", Courier, monospace, ${EMOJI_FALLBACK}`
  }
}

/** Cool slate blue for developers. Matches the CLI slate skin. */
export const slateTheme: DesktopTheme = {
  name: 'slate',
  label: 'Slate',
  description: 'Cool slate blue — focused developer theme',
  ...THEME_PRESET_PALETTES.slate,
  typography: {
    fontMono: `"JetBrains Mono", ${SYSTEM_MONO}`
  }
}

/** Arctic Scandinavian palette with cold ice blue and deep slate. */
export const nordTheme: DesktopTheme = {
  name: 'nord',
  label: 'Nord',
  description: 'Arctic Scandinavian cold ice blue and slate',
  ...THEME_PRESET_PALETTES.nord,
  terminal: {
    foreground: '#2e3440',
    black: '#3b4252',
    red: '#bf616a',
    green: '#a3be8c',
    yellow: '#ebcb8b',
    blue: '#81a1c1',
    magenta: '#b48ead',
    cyan: '#88c0d0',
    white: '#e5e9f0',
    brightBlack: '#4c566a',
    brightRed: '#d08770',
    brightGreen: '#8fbcbb',
    brightYellow: '#ebcb8b',
    brightBlue: '#5e81ac',
    brightMagenta: '#b48ead',
    brightCyan: '#8fbcbb',
    brightWhite: '#eceff4'
  },
  darkTerminal: {
    foreground: '#eceff4',
    black: '#3b4252',
    red: '#bf616a',
    green: '#a3be8c',
    yellow: '#ebcb8b',
    blue: '#81a1c1',
    magenta: '#b48ead',
    cyan: '#88c0d0',
    white: '#e5e9f0',
    brightBlack: '#4c566a',
    brightRed: '#d08770',
    brightGreen: '#8fbcbb',
    brightYellow: '#ebcb8b',
    brightBlue: '#5e81ac',
    brightMagenta: '#b48ead',
    brightCyan: '#8fbcbb',
    brightWhite: '#eceff4'
  }
}

/** Tokyo night neon lights with deep midnight navy & lavender. */
export const tokyoNightTheme: DesktopTheme = {
  name: 'tokyo-night',
  label: 'Tokyo Night',
  description: 'Shinjuku night neon with deep navy and lavender',
  ...THEME_PRESET_PALETTES['tokyo-night'],
  terminal: {
    foreground: '#343b58',
    black: '#15161e',
    red: '#8c4351',
    green: '#485e30',
    yellow: '#8f5e15',
    blue: '#34548a',
    magenta: '#5a4a78',
    cyan: '#0f4b6e',
    white: '#a9b1d6',
    brightBlack: '#414868',
    brightRed: '#8c4351',
    brightGreen: '#485e30',
    brightYellow: '#8f5e15',
    brightBlue: '#34548a',
    brightMagenta: '#5a4a78',
    brightCyan: '#0f4b6e',
    brightWhite: '#c0caf5'
  },
  darkTerminal: {
    foreground: '#a9b1d6',
    black: '#15161e',
    red: '#f7768e',
    green: '#9ece6a',
    yellow: '#e0af68',
    blue: '#7aa2f7',
    magenta: '#bb9af7',
    cyan: '#7dcfff',
    white: '#a9b1d6',
    brightBlack: '#414868',
    brightRed: '#ff7a93',
    brightGreen: '#b9f27c',
    brightYellow: '#ff9e64',
    brightBlue: '#7da6ff',
    brightMagenta: '#c0caf5',
    brightCyan: '#0db9d7',
    brightWhite: '#c0caf5'
  }
}

/** Famous Gothic high-contrast dark theme with vibrant pastel neon accents. */
export const draculaTheme: DesktopTheme = {
  name: 'dracula',
  label: 'Dracula',
  description: 'Gothic high-contrast vampire purple, pink, and cyan',
  ...THEME_PRESET_PALETTES.dracula,
  terminal: {
    foreground: '#282a36',
    black: '#21222c',
    red: '#ff5555',
    green: '#50fa7b',
    yellow: '#f1fa8c',
    blue: '#bd93f9',
    magenta: '#ff79c6',
    cyan: '#8be9fd',
    white: '#f8f8f2',
    brightBlack: '#6272a4',
    brightRed: '#ff6e6e',
    brightGreen: '#69ff94',
    brightYellow: '#ffffa5',
    brightBlue: '#d6acff',
    brightMagenta: '#ff92df',
    brightCyan: '#a4ffff',
    brightWhite: '#ffffff'
  },
  darkTerminal: {
    foreground: '#f8f8f2',
    black: '#21222c',
    red: '#ff5555',
    green: '#50fa7b',
    yellow: '#f1fa8c',
    blue: '#bd93f9',
    magenta: '#ff79c6',
    cyan: '#8be9fd',
    white: '#f8f8f2',
    brightBlack: '#6272a4',
    brightRed: '#ff6e6e',
    brightGreen: '#69ff94',
    brightYellow: '#ffffa5',
    brightBlue: '#d6acff',
    brightMagenta: '#ff92df',
    brightCyan: '#a4ffff',
    brightWhite: '#ffffff'
  }
}

/** Rosé Pine — Natural pine, soft rose gold warmth, and muted dusk. */
export const rosePineTheme: DesktopTheme = {
  name: 'rose-pine',
  label: 'Rosé Pine',
  description: 'Nordic pine, warm peach, soft gold, and sage',
  ...THEME_PRESET_PALETTES['rose-pine'],
  terminal: {
    foreground: '#575279',
    black: '#26233a',
    red: '#b4637a',
    green: '#286983',
    yellow: '#ea9d34',
    blue: '#56949f',
    magenta: '#907aa9',
    cyan: '#d7827e',
    white: '#575279',
    brightBlack: '#797593',
    brightRed: '#b4637a',
    brightGreen: '#286983',
    brightYellow: '#ea9d34',
    brightBlue: '#56949f',
    brightMagenta: '#907aa9',
    brightCyan: '#d7827e',
    brightWhite: '#575279'
  },
  darkTerminal: {
    foreground: '#e0def4',
    black: '#26233a',
    red: '#eb6f92',
    green: '#31748f',
    yellow: '#f6c177',
    blue: '#9ccfd8',
    magenta: '#c4a7e7',
    cyan: '#ebbcba',
    white: '#e0def4',
    brightBlack: '#6e6a86',
    brightRed: '#eb6f92',
    brightGreen: '#31748f',
    brightYellow: '#f6c177',
    brightBlue: '#9ccfd8',
    brightMagenta: '#c4a7e7',
    brightCyan: '#ebbcba',
    brightWhite: '#e0def4'
  }
}

/** Retro warm earth tones and amber groove. */
export const gruvboxTheme: DesktopTheme = {
  name: 'gruvbox',
  label: 'Gruvbox',
  description: 'Retro warm earth tones, amber, and forest greens',
  ...THEME_PRESET_PALETTES.gruvbox,
  terminal: {
    foreground: '#3c3836',
    black: '#fbf1c7',
    red: '#cc241d',
    green: '#98971a',
    yellow: '#d79921',
    blue: '#458588',
    magenta: '#b16286',
    cyan: '#689d6a',
    white: '#7c6f64',
    brightBlack: '#928374',
    brightRed: '#9d0006',
    brightGreen: '#79740e',
    brightYellow: '#b57614',
    brightBlue: '#076678',
    brightMagenta: '#8f3f71',
    brightCyan: '#427b58',
    brightWhite: '#3c3836'
  },
  darkTerminal: {
    foreground: '#ebdbb2',
    black: '#282828',
    red: '#cc241d',
    green: '#98971a',
    yellow: '#d79921',
    blue: '#458588',
    magenta: '#b16286',
    cyan: '#689d6a',
    white: '#a89984',
    brightBlack: '#928374',
    brightRed: '#fb4934',
    brightGreen: '#b8bb26',
    brightYellow: '#fabd2f',
    brightBlue: '#83a598',
    brightMagenta: '#d3869b',
    brightCyan: '#8ec07c',
    brightWhite: '#ebdbb2'
  }
}

/** Deep matte charcoal black with solar amber accents. */
export const vesperTheme: DesktopTheme = {
  name: 'vesper',
  label: 'Vesper',
  description: 'Charcoal matte black with solar gold accents',
  ...THEME_PRESET_PALETTES.vesper,
  terminal: {
    foreground: '#101010',
    black: '#ffffff',
    red: '#e53935',
    green: '#43a047',
    yellow: '#f57c00',
    blue: '#1e88e5',
    magenta: '#8e24aa',
    cyan: '#00acc1',
    white: '#656565',
    brightBlack: '#9e9e9e',
    brightRed: '#d32f2f',
    brightGreen: '#388e3c',
    brightYellow: '#ef6c00',
    brightBlue: '#1976d2',
    brightMagenta: '#7b1fa2',
    brightCyan: '#0097a7',
    brightWhite: '#101010'
  },
  darkTerminal: {
    foreground: '#ffffff',
    black: '#161616',
    red: '#ff5555',
    green: '#79dcaa',
    yellow: '#ffc799',
    blue: '#65b2ff',
    magenta: '#b9a1f5',
    cyan: '#78e2e2',
    white: '#a0a0a0',
    brightBlack: '#505050',
    brightRed: '#ff6e6e',
    brightGreen: '#99e8be',
    brightYellow: '#ffd6b3',
    brightBlue: '#8ac4ff',
    brightMagenta: '#cbbafe',
    brightCyan: '#95eded',
    brightWhite: '#ffffff'
  }
}

/** Retro 80s outrun aesthetic with neon laser magenta and grid cyan. */
export const synthwave84Theme: DesktopTheme = {
  name: 'synthwave-84',
  label: "Synthwave '84",
  description: 'Retro 80s neon laser magenta and deep purple',
  ...THEME_PRESET_PALETTES['synthwave-84'],
  terminal: {
    foreground: '#2b213a',
    black: '#f6effb',
    red: '#fe4450',
    green: '#009966',
    yellow: '#cc8800',
    blue: '#0077aa',
    magenta: '#b8278f',
    cyan: '#009bb3',
    white: '#725b8a',
    brightBlack: '#9980b3',
    brightRed: '#fe4450',
    brightGreen: '#00b377',
    brightYellow: '#e69900',
    brightBlue: '#0088cc',
    brightMagenta: '#cc299e',
    brightCyan: '#00b8d4',
    brightWhite: '#2b213a'
  },
  darkTerminal: {
    foreground: '#f92aad',
    black: '#241b2f',
    red: '#fe4450',
    green: '#72f1b8',
    yellow: '#fede5d',
    blue: '#03edf9',
    magenta: '#ff7edb',
    cyan: '#36f9f6',
    white: '#f92aad',
    brightBlack: '#614d85',
    brightRed: '#ff626c',
    brightGreen: '#8bf5c6',
    brightYellow: '#feee83',
    brightBlue: '#34f0fb',
    brightMagenta: '#ff9ae4',
    brightCyan: '#61fbf8',
    brightWhite: '#ffffff'
  }
}

/** Oceanic trench midnight blue with glowing bioluminescent cyan. */
export const abyssTheme: DesktopTheme = {
  name: 'abyss',
  label: 'Abyss',
  description: 'Deep ocean bioluminescence and vibrant cyan',
  ...THEME_PRESET_PALETTES.abyss,
  terminal: {
    foreground: '#0d2838',
    black: '#eaf4f7',
    red: '#d9383a',
    green: '#008855',
    yellow: '#cc8800',
    blue: '#007799',
    magenta: '#8844aa',
    cyan: '#0099b8',
    white: '#3a697e',
    brightBlack: '#5588a0',
    brightRed: '#e54b4d',
    brightGreen: '#00aa66',
    brightYellow: '#e69900',
    brightBlue: '#0099cc',
    brightMagenta: '#aa55cc',
    brightCyan: '#00b8dd',
    brightWhite: '#0d2838'
  },
  darkTerminal: {
    foreground: '#b2c8d9',
    black: '#081524',
    red: '#ff4b4b',
    green: '#22c55e',
    yellow: '#facc15',
    blue: '#38bdf8',
    magenta: '#a855f7',
    cyan: '#00e5ff',
    white: '#b2c8d9',
    brightBlack: '#1e3a5f',
    brightRed: '#ff6e6e',
    brightGreen: '#4ade80',
    brightYellow: '#fde047',
    brightBlue: '#60a5fa',
    brightMagenta: '#c084fc',
    brightCyan: '#38f3ff',
    brightWhite: '#e0f2fe'
  }
}

/** Dreamy twilight purple transitioning into warm coral sunrise. */
export const auraSunsetTheme: DesktopTheme = {
  name: 'aura-sunset',
  label: 'Aura Sunset',
  description: 'Twilight velvet purple with coral sunset warmth',
  ...THEME_PRESET_PALETTES['aura-sunset'],
  terminal: {
    foreground: '#2f2338',
    black: '#faf5f8',
    red: '#e0284f',
    green: '#009966',
    yellow: '#cc7700',
    blue: '#6b3ba7',
    magenta: '#cf3d6a',
    cyan: '#8a4fff',
    white: '#7a637d',
    brightBlack: '#9c81a0',
    brightRed: '#e0284f',
    brightGreen: '#00b377',
    brightYellow: '#e68800',
    brightBlue: '#844dcc',
    brightMagenta: '#e64577',
    brightCyan: '#a277ff',
    brightWhite: '#2f2338'
  },
  darkTerminal: {
    foreground: '#edecee',
    black: '#15141b',
    red: '#ff6767',
    green: '#61ffca',
    yellow: '#ffca85',
    blue: '#82e2ff',
    magenta: '#a277ff',
    cyan: '#edecee',
    white: '#6d6d6d',
    brightBlack: '#4d4d4d',
    brightRed: '#ff7e7e',
    brightGreen: '#7cffd3',
    brightYellow: '#ffd69c',
    brightBlue: '#9ee7ff',
    brightMagenta: '#b794ff',
    brightCyan: '#ffffff',
    brightWhite: '#ffffff'
  }
}

/** Contemporary pastel-calibrated code focus palette. */
export const monokaiProTheme: DesktopTheme = {
  name: 'monokai-pro',
  label: 'Monokai Pro',
  description: 'Contemporary pastel-calibrated code focus palette',
  ...THEME_PRESET_PALETTES['monokai-pro'],
  terminal: {
    foreground: '#363537',
    black: '#faf8f5',
    red: '#e53935',
    green: '#689f38',
    yellow: '#fbc02d',
    blue: '#f57c00',
    magenta: '#7b1fa2',
    cyan: '#0097a7',
    white: '#787676',
    brightBlack: '#9e9e9e',
    brightRed: '#e53935',
    brightGreen: '#7cb342',
    brightYellow: '#fdd835',
    brightBlue: '#fb8c00',
    brightMagenta: '#8e24aa',
    brightCyan: '#00acc1',
    brightWhite: '#363537'
  },
  darkTerminal: {
    foreground: '#fcfcfa',
    black: '#221f22',
    red: '#ff6188',
    green: '#a9dc76',
    yellow: '#ffd866',
    blue: '#fc9867',
    magenta: '#ab9df2',
    cyan: '#78dce8',
    white: '#fcfcfa',
    brightBlack: '#727072',
    brightRed: '#ff789c',
    brightGreen: '#b8e28d',
    brightYellow: '#ffe085',
    brightBlue: '#fdae85',
    brightMagenta: '#beaff7',
    brightCyan: '#95e4ee',
    brightWhite: '#ffffff'
  }
}


export const BUILTIN_THEMES: Record<string, DesktopTheme> = {
  zavorth: zavorthTheme,
  classic: classicTheme,
  github: githubTheme,
  catppuccin: catppuccinTheme,
  everforest: everforestTheme,
  solarized: solarizedTheme,
  'classic-alt': classicAltTheme,
  midnight: midnightTheme,
  ember: emberTheme,
  mono: monoTheme,
  slate: slateTheme,
  cyberpunk: cyberpunkTheme,
  nord: nordTheme,
  'tokyo-night': tokyoNightTheme,
  dracula: draculaTheme,
  'rose-pine': rosePineTheme,
  gruvbox: gruvboxTheme,
  vesper: vesperTheme,
  'synthwave-84': synthwave84Theme,
  abyss: abyssTheme,
  'aura-sunset': auraSunsetTheme,
  'monokai-pro': monokaiProTheme
}

export const BUILTIN_THEME_LIST = Object.values(BUILTIN_THEMES)

/** Skin used when nothing is persisted or the persisted name is retired. */
export const DEFAULT_SKIN_NAME = 'zavorth'
