import * as fs from 'node:fs';
import * as path from 'node:path';
import { logger } from '../../../logger.js';

export type DesktopCompanionPhase = 'listening' | 'composer';

export interface DesktopCompanionState {
  readonly enabled: boolean;
  readonly visible: boolean;
  readonly shortcut: string;
  readonly initialPhase: DesktopCompanionPhase;
  readonly lastTriggeredAt?: string;
}

export class DesktopCompanionControlService {
  private static instance: DesktopCompanionControlService | null = null;
  private readonly configPath: string;

  private state: DesktopCompanionState = {
    enabled: true,
    visible: false,
    shortcut: 'Alt+Space',
    initialPhase: 'listening',
  };

  constructor(options?: { configPath?: string }) {
    this.configPath =
      options?.configPath ||
      path.join(process.cwd(), 'data', 'runtime', 'desktop-companion-state.json');
    this.loadPersistedState();
  }

  public static getInstance(options?: { configPath?: string }): DesktopCompanionControlService {
    if (!DesktopCompanionControlService.instance) {
      DesktopCompanionControlService.instance = new DesktopCompanionControlService(options);
    }
    return DesktopCompanionControlService.instance;
  }

  public static resetInstance(): void {
    DesktopCompanionControlService.instance = null;
  }

  public getState(): Readonly<DesktopCompanionState> {
    return { ...this.state };
  }

  public setEnabled(enabled: boolean): DesktopCompanionState {
    this.state = {
      ...this.state,
      enabled,
      visible: enabled ? this.state.visible : false,
    };
    this.persistState();
    return this.getState();
  }

  public setShortcut(shortcut: string): DesktopCompanionState {
    const clean = shortcut.trim();
    if (!clean) {
      throw new Error('Shortcut accelerator chord cannot be empty.');
    }
    this.state = { ...this.state, shortcut: clean };
    this.persistState();
    return this.getState();
  }

  public setInitialPhase(phase: DesktopCompanionPhase): DesktopCompanionState {
    if (phase !== 'listening' && phase !== 'composer') {
      throw new Error('initialPhase must be either "listening" or "composer".');
    }
    this.state = { ...this.state, initialPhase: phase };
    this.persistState();
    return this.getState();
  }

  public show(): DesktopCompanionState {
    if (!this.state.enabled) {
      throw new Error('Cannot show Companion surface because it is currently disabled.');
    }
    this.state = {
      ...this.state,
      visible: true,
      lastTriggeredAt: new Date().toISOString(),
    };
    this.persistState();
    return this.getState();
  }

  public hide(): DesktopCompanionState {
    this.state = { ...this.state, visible: false };
    this.persistState();
    return this.getState();
  }

  public toggle(): DesktopCompanionState {
    if (!this.state.enabled) {
      throw new Error('Cannot toggle Companion surface because it is currently disabled.');
    }
    this.state = {
      ...this.state,
      visible: !this.state.visible,
      lastTriggeredAt: !this.state.visible ? new Date().toISOString() : this.state.lastTriggeredAt,
    };
    this.persistState();
    return this.getState();
  }

  private loadPersistedState(): void {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DesktopCompanionState>;
        this.state = {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          visible: typeof parsed.visible === 'boolean' ? parsed.visible : false,
          shortcut: typeof parsed.shortcut === 'string' && parsed.shortcut.trim() ? parsed.shortcut.trim() : 'Alt+Space',
          initialPhase: parsed.initialPhase === 'composer' ? 'composer' : 'listening',
          lastTriggeredAt: parsed.lastTriggeredAt,
        };
      }
    } catch (err) {
      logger.warn('[DesktopCompanionControlService] Failed to load persisted state, using defaults', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private persistState(): void {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.configPath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch (err) {
      logger.error('[DesktopCompanionControlService] Failed to persist state', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
