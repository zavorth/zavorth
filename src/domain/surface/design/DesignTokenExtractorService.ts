import fs from 'node:fs';
import path from 'node:path';
import type { DesignTokenSet } from '../../../contracts/design/DesignArtifactContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface TokenValidationReport {
  readonly valid: boolean;
  readonly missingEssentialTokens: readonly string[];
  readonly warnings: readonly string[];
  readonly tokenCount: number;
}

export interface ExtractedBrandProfile {
  readonly name: string;
  readonly sourceFiles: readonly string[];
  readonly tokens: DesignTokenSet;
  readonly report: TokenValidationReport;
}

export const BRAND_PRESETS: Record<string, DesignTokenSet> = {
  'cyberpunk-terminal': {
    id: 'preset-cyberpunk-terminal',
    name: 'Cyberpunk Terminal',
    color: {
      background: '#07140f',
      surface: '#0d231a',
      primary: '#00e88f',
      secondary: '#38bdf8',
      accent: '#f59e0b',
      text: '#effaf3',
      muted: '#6ee7b7',
      border: '#00e88f33',
    },
    spacing: {
      xs: '4px',
      sm: '8px',
      md: '16px',
      lg: '24px',
      xl: '32px',
    },
    typography: {
      sans: 'system-ui, -apple-system, sans-serif',
      mono: 'JetBrains Mono, Fira Code, monospace',
      base: '15px',
      heading: '28px',
    },
    radius: {
      sm: '2px',
      md: '4px',
      lg: '8px',
      full: '9999px',
    },
    shadow: {
      sm: '0 1px 2px rgba(0, 232, 143, 0.1)',
      md: '0 4px 12px rgba(0, 232, 143, 0.15)',
      lg: '0 8px 24px rgba(0, 0, 0, 0.6)',
    },
  },
  'modern-saas': {
    id: 'preset-modern-saas',
    name: 'Modern SaaS (Slate & Emerald)',
    color: {
      background: '#0f172a',
      surface: '#1e293b',
      primary: '#10b981',
      secondary: '#6366f1',
      accent: '#06b6d4',
      text: '#f8fafc',
      muted: '#94a3b8',
      border: '#334155',
    },
    spacing: {
      xs: '4px',
      sm: '8px',
      md: '16px',
      lg: '24px',
      xl: '32px',
    },
    typography: {
      sans: 'Inter, system-ui, sans-serif',
      mono: 'ui-monospace, monospace',
      base: '16px',
      heading: '32px',
    },
    radius: {
      sm: '6px',
      md: '10px',
      lg: '16px',
      full: '9999px',
    },
    shadow: {
      sm: '0 1px 3px rgba(0, 0, 0, 0.2)',
      md: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
      lg: '0 10px 15px -3px rgba(0, 0, 0, 0.4)',
    },
  },
  'minimalist-editorial': {
    id: 'preset-minimalist-editorial',
    name: 'Minimalist Editorial',
    color: {
      background: '#fbfbfa',
      surface: '#ffffff',
      primary: '#18181b',
      secondary: '#71717a',
      accent: '#d97706',
      text: '#09090b',
      muted: '#a1a1aa',
      border: '#e4e4e7',
    },
    spacing: {
      xs: '6px',
      sm: '12px',
      md: '20px',
      lg: '32px',
      xl: '48px',
    },
    typography: {
      sans: 'Newsreader, Georgia, serif',
      mono: 'Courier New, monospace',
      base: '17px',
      heading: '36px',
    },
    radius: {
      sm: '0px',
      md: '2px',
      lg: '4px',
      full: '9999px',
    },
    shadow: {
      sm: '0 1px 2px rgba(0, 0, 0, 0.04)',
      md: '0 4px 8px rgba(0, 0, 0, 0.06)',
      lg: '0 12px 24px rgba(0, 0, 0, 0.08)',
    },
  },
};

export class DesignTokenExtractorService {
  public extractFromText(cssOrConfigText: string, sourceName = 'codebase'): ExtractedBrandProfile {
    const color: Record<string, string> = {};
    const spacing: Record<string, string> = {};
    const typography: Record<string, string> = {};
    const radius: Record<string, string> = {};
    const shadow: Record<string, string> = {};

    // 1. CSS variable parsing (--primary, --background, --radius, --zv-*)
    const cssVarRegex = /--([a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g;
    let match: RegExpExecArray | null;
    while ((match = cssVarRegex.exec(cssOrConfigText)) !== null) {
      const varName = match[1].toLowerCase();
      const val = match[2].trim();

      if (varName.includes('color') || varName.includes('bg') || varName.includes('primary') || varName.includes('accent') || varName.includes('text') || varName.includes('surface') || varName.includes('border') || /^#[0-9a-f]{3,8}$/i.test(val)) {
        color[varName] = val;
      } else if (varName.includes('spacing') || varName.includes('gap') || varName.includes('pad') || varName.includes('margin')) {
        spacing[varName] = val;
      } else if (varName.includes('font') || varName.includes('text') || varName.includes('line')) {
        typography[varName] = val;
      } else if (varName.includes('radius') || varName.includes('round')) {
        radius[varName] = val;
      } else if (varName.includes('shadow')) {
        shadow[varName] = val;
      } else {
        color[varName] = val;
      }
    }

    // 2. Hex colors found in tailwind config or themes
    const hexRegex = /["']?(primary|secondary|accent|background|foreground|muted)["']?\s*:\s*["'](#[0-9a-fA-F]{3,6})["']/g;
    while ((match = hexRegex.exec(cssOrConfigText)) !== null) {
      color[match[1]] = match[2];
    }

    // Fallbacks if incomplete
    const fallbackPreset = BRAND_PRESETS['modern-saas']!;
    const completeTokens: DesignTokenSet = {
      id: `tokens-${Date.now()}`,
      name: `Brand Tokens (${sourceName})`,
      color: Object.keys(color).length > 0 ? color : { ...fallbackPreset.color },
      spacing: Object.keys(spacing).length > 0 ? spacing : { ...fallbackPreset.spacing },
      typography: Object.keys(typography).length > 0 ? typography : { ...fallbackPreset.typography },
      radius: Object.keys(radius).length > 0 ? radius : { ...fallbackPreset.radius },
      shadow: Object.keys(shadow).length > 0 ? shadow : { ...fallbackPreset.shadow },
    };

    const report = this.validateTokens(completeTokens);

    return {
      name: sourceName,
      sourceFiles: [sourceName],
      tokens: completeTokens,
      report,
    };
  }

  public extractFromDirectory(dirPath: string): ExtractedBrandProfile {
    const candidates = [
      'tailwind.config.js',
      'tailwind.config.ts',
      'tailwind.config.mjs',
      'tailwind.config.cjs',
      'src/app/globals.css',
      'src/globals.css',
      'src/index.css',
      'components.json',
      'theme.json',
    ];

    const foundFiles: string[] = [];
    let aggregatedContent = '';

    for (const rel of candidates) {
      const fullPath = path.resolve(dirPath, rel);
      if (fs.existsSync(fullPath)) {
        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          aggregatedContent += `\n/* file: ${rel} */\n${content}`;
          foundFiles.push(rel);
        } catch (err: unknown) {
          logger.warn(`[DesignTokenExtractorService] Failed to read ${fullPath}`, err);
        }
      }
    }

    if (foundFiles.length === 0) {
      const preset = BRAND_PRESETS['modern-saas']!;
      return {
        name: 'default-preset',
        sourceFiles: [],
        tokens: preset,
        report: this.validateTokens(preset),
      };
    }

    const profile = this.extractFromText(aggregatedContent, path.basename(dirPath));
    return {
      ...profile,
      sourceFiles: foundFiles,
    };
  }

  public validateTokens(tokens: DesignTokenSet): TokenValidationReport {
    const missing: string[] = [];
    const warnings: string[] = [];

    const essentialColors = ['primary', 'background'];
    for (const k of essentialColors) {
      if (!Object.keys(tokens.color).some((c) => c.includes(k))) {
        missing.push(`color.${k}`);
      }
    }

    const tokenCount =
      Object.keys(tokens.color).length +
      Object.keys(tokens.spacing).length +
      Object.keys(tokens.typography).length +
      Object.keys(tokens.radius).length +
      Object.keys(tokens.shadow).length;

    if (tokenCount < 6) {
      warnings.push('Extracted token set is sparse; recommended to provide at least 6 tokens.');
    }

    return {
      valid: missing.length === 0,
      missingEssentialTokens: missing,
      warnings,
      tokenCount,
    };
  }

  public getPreset(name: string): DesignTokenSet | null {
    return BRAND_PRESETS[name] ?? null;
  }

  public listPresets(): readonly string[] {
    return Object.keys(BRAND_PRESETS);
  }
}

let defaultTokenExtractorService: DesignTokenExtractorService | null = null;

export function getDefaultDesignTokenExtractorService(): DesignTokenExtractorService {
  if (!defaultTokenExtractorService) {
    defaultTokenExtractorService = new DesignTokenExtractorService();
  }
  return defaultTokenExtractorService;
}
