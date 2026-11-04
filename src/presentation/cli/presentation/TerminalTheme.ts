import pc from 'picocolors';
import {
  SkinEngine,
  hexToAnsiForeground,
  hexToAnsiBackground,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/theme/SkinEngine.ts';

const ZAVORTH_BRAND = '\u001b[38;2;0;232;143m';
const ZAVORTH_BRAND_BRIGHT = '\u001b[38;2;52;255;180m';
const ZAVORTH_INFO = '\u001b[38;2;6;182;212m';
const ZAVORTH_WARNING = '\u001b[38;2;245;158;11m';
const ZAVORTH_SUCCESS = '\u001b[38;2;16;185;129m';
const ZAVORTH_ERROR = '\u001b[38;2;239;68;68m';
const ZAVORTH_HIGHLIGHT = '\u001b[48;2;0;232;143m\u001b[30m';
const ANSI_RESET = '\u001b[0m';

function resolveColor(key: string, defaultAnsi: string): (text: string) => string {
  return (text: string) => {
    const skin = SkinEngine.getActiveSkin();
    if (skin.name === 'default' || !skin.colors || !skin.colors[key]) {
      return `${defaultAnsi}${text}${ANSI_RESET}`;
    }
    const ansi = hexToAnsiForeground(skin.colors[key]!);
    return ansi ? `${ansi}${text}${ANSI_RESET}` : `${defaultAnsi}${text}${ANSI_RESET}`;
  };
}

export const TerminalTheme = {
  colors: {
    primary: resolveColor('primary', ZAVORTH_BRAND),
    primaryLight: resolveColor('primaryLight', ZAVORTH_BRAND_BRIGHT),
    primaryDark: resolveColor('primaryDark', ZAVORTH_BRAND),
    secondary: (text: string) => pc.gray(text),
    success: resolveColor('success', ZAVORTH_SUCCESS),
    error: resolveColor('error', ZAVORTH_ERROR),
    warning: resolveColor('warning', ZAVORTH_WARNING),
    warn: resolveColor('warning', ZAVORTH_WARNING),
    info: resolveColor('info', ZAVORTH_INFO),
    dim: (text: string) => pc.dim(text),
    muted: (text: string) => pc.gray(text),
    highlight: (text: string) => {
      const skin = SkinEngine.getActiveSkin();
      if (skin.name === 'default' || !skin.colors?.primary) {
        return `${ZAVORTH_HIGHLIGHT}${text}${ANSI_RESET}`;
      }
      const bg = hexToAnsiBackground(skin.colors.primary);
      return bg ? `${bg}\u001b[30m${text}${ANSI_RESET}` : `${ZAVORTH_HIGHLIGHT}${text}${ANSI_RESET}`;
    },
    bold: (text: string) => pc.bold(text),
    accent: resolveColor('accent', ZAVORTH_BRAND_BRIGHT),
  },
  symbols: {
    check: '✓',
    cross: '✗',
    info: '→',
    warning: '⚠',
    arrow: '→',
    dot: '•',
  },
  format: {
    bold: (text: string) => pc.bold(text),
    italic: (text: string) => pc.italic(text),
    underline: (text: string) => pc.underline(text),
    strikethrough: (text: string) => pc.strikethrough(text),
  },
  get toolPrefix(): string {
    return SkinEngine.getActiveSkin().tool_prefix || '┊';
  },
  get branding() {
    return SkinEngine.getActiveSkin().branding;
  },
};
