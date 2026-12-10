import fs from 'node:fs';
import { loadUiYaml } from '../../../shared/config/uiGate.js';
import { yamlFirst } from '../../../shared/config/yamlPrecedence.js';
import path from 'node:path';
import os from 'node:os';
import { envString } from '@zavorth/config/runtimeEnv';
import { logger } from '../../../logger.js';

export interface SkinColors {
  readonly primary?: string;
  readonly primaryLight?: string;
  readonly primaryDark?: string;
  readonly secondary?: string;
  readonly success?: string;
  readonly error?: string;
  readonly warning?: string;
  readonly info?: string;
  readonly dim?: string;
  readonly muted?: string;
  readonly highlight?: string;
  readonly accent?: string;
  readonly banner_border?: string;
  readonly banner_title?: string;
  readonly banner_accent?: string;
  readonly [key: string]: string | undefined;
}

export interface SkinSpinner {
  readonly style?: string;
  readonly interval?: number;
  readonly frames?: readonly string[];
  readonly wings?: readonly (readonly [string, string])[];
}

export interface SkinBranding {
  readonly agent_name?: string;
  readonly welcome?: string;
  readonly goodbye?: string;
  readonly response_label?: string;
  readonly prompt_symbol?: string;
  readonly help_header?: string;
  readonly [key: string]: string | undefined;
}

export interface SkinConfig {
  readonly name: string;
  readonly description?: string;
  readonly colors?: SkinColors;
  readonly light_colors?: SkinColors;
  readonly dark_colors?: SkinColors;
  readonly spinner?: SkinSpinner;
  readonly branding?: SkinBranding;
  readonly tool_prefix?: string;
  readonly tool_emojis?: Readonly<Record<string, string>>;
  readonly banner_logo?: string;
  readonly banner_hero?: string;
}

export const DEFAULT_ZAVORTH_SKIN: SkinConfig = {
  name: 'default',
  description: 'Zavorth Signature Emerald Brand Theme (#00e88f)',
  colors: {
    primary: '#00e88f',
    primaryLight: '#34ffb4',
    primaryDark: '#00e88f',
    secondary: '#808080',
    success: '#10b981',
    error: '#ef4444',
    warning: '#f59e0b',
    info: '#06b6d4',
    accent: '#34ffb4',
  },
  spinner: {
    style: 'dots',
    interval: 80,
    frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  },
  branding: {
    agent_name: 'Zavorth',
    welcome: 'Welcome to Zavorth! Terminal-as-a-channel active.',
    goodbye: 'Session closed.',
    prompt_symbol: '❯',
    help_header: 'Available Commands',
  },
  tool_prefix: '┊',
};

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace(/^#/, '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  return null;
}

export function hexToAnsiForeground(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  return `\u001b[38;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

export function hexToAnsiBackground(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  return `\u001b[48;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

export class SkinEngine {
  private static activeSkin: SkinConfig = DEFAULT_ZAVORTH_SKIN;
  private static skinListeners: Array<(skin: SkinConfig) => void> = [];

  public static getSkinsDirectory(): string {
    const homeDir = envString('ZAVORTH_HOME') ?? path.join(os.homedir(), '.zavorth');
    return path.join(homeDir, 'skins');
  }

  public static getActiveSkin(): SkinConfig {
    return this.activeSkin;
  }

  public static onSkinChange(listener: (skin: SkinConfig) => void): void {
    this.skinListeners.push(listener);
  }

  public static listAvailableSkins(): SkinConfig[] {
    const skins: SkinConfig[] = [DEFAULT_ZAVORTH_SKIN];
    const skinsDir = this.getSkinsDirectory();

    if (fs.existsSync(skinsDir)) {
      try {
        const files = fs.readdirSync(skinsDir).filter((f) => f.endsWith('.json') && f !== 'active.json');
        for (const file of files) {
          try {
            const raw = fs.readFileSync(path.join(skinsDir, file), 'utf-8');
            const parsed = JSON.parse(raw) as SkinConfig;
            if (parsed && typeof parsed.name === 'string' && parsed.name !== 'default') {
              skins.push(parsed);
            }
          } catch (error) { logger.debug('Ignore malformed skin files gracefully', error); }
        }
      } catch (error) { logger.debug('Ignore read directory errors', error); }
    }

    return skins;
  }

  public static loadSkin(name: string): SkinConfig | null {
    const normalized = name.trim().toLowerCase();
    if (normalized === 'default') {
      return DEFAULT_ZAVORTH_SKIN;
    }

    const skinsDir = this.getSkinsDirectory();
    const filePath = path.join(skinsDir, `${normalized}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(raw) as SkinConfig;
      } catch {
        return null;
      }
    }

    return null;
  }

  public static applySkin(nameOrConfig: string | SkinConfig): boolean {
    let targetConfig: SkinConfig | null = null;
    if (typeof nameOrConfig === 'string') {
      targetConfig = this.loadSkin(nameOrConfig);
    } else {
      targetConfig = nameOrConfig;
    }

    if (!targetConfig) {
      return false;
    }

    this.activeSkin = targetConfig;
    for (const listener of this.skinListeners) {
      try {
        listener(this.activeSkin);
      } catch (error) { logger.debug('Safe dispatch', error); }
    }
    return true;
  }

  public static saveActiveSkinPreference(name: string): void {
    const skinsDir = this.getSkinsDirectory();
    try {
      if (!fs.existsSync(skinsDir)) {
        fs.mkdirSync(skinsDir, { recursive: true });
      }
      fs.writeFileSync(
        path.join(skinsDir, 'active.json'),
        JSON.stringify({ active: name }, null, 2),
        'utf-8',
      );
    } catch (error) { logger.debug('Ignore write errors in restricted environments', error); }
  }

  public static loadActiveSkinPreference(): string {
    const yamlSkin = loadUiYaml().skin?.trim() || null;
    if (yamlSkin) return yamlSkin;
    const envSkin = yamlFirst(null, envString('ZAVORTH_SKIN'), 'ZAVORTH_SKIN', 'ui.skin', (raw) => raw.trim(), '');
    if (envSkin) return envSkin;
    const skinsDir = this.getSkinsDirectory();
    const activeFile = path.join(skinsDir, 'active.json');
    if (fs.existsSync(activeFile)) {
      try {
        const raw = fs.readFileSync(activeFile, 'utf-8');
        const data = JSON.parse(raw) as { active?: string };
        if (typeof data.active === 'string') {
          return data.active.trim();
        }
      } catch (error) { logger.debug('Fall back to default', error); }
    }
    return 'default';
  }

  public static initialize(): void {
    const preferred = this.loadActiveSkinPreference();
    if (preferred && preferred !== 'default') {
      this.applySkin(preferred);
    }
  }
}
