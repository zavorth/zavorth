import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { logger } from '../../../logger.js';

export type DesktopIslandMode = 'strip' | 'panel' | 'pinned';

export interface DesktopIslandState {
  readonly visible: boolean;
  readonly mode: DesktopIslandMode;
  readonly hotkey: string;
  readonly autoListenMic: boolean;
  readonly autoInspectScreen: boolean;
  readonly activePromptBuffer?: string;
  readonly lastTriggeredAt?: string;
}

export interface ShortcutTriggerPayload {
  readonly selectedText?: string;
  readonly audioTranscript?: string;
  readonly intentHint?: string;
  readonly triggerMode: 'voice' | 'text' | 'selection';
  readonly triggeredAt: string;
}

export class DesktopIslandControlService {
  private static instance: DesktopIslandControlService | null = null;
  private readonly configPath: string;

  private state: DesktopIslandState = {
    visible: true,
    mode: 'strip',
    hotkey: 'CommandOrControl+Shift+Space',
    autoListenMic: false,
    autoInspectScreen: true,
  };

  constructor(options?: { configPath?: string }) {
    this.configPath =
      options?.configPath ||
      path.join(process.cwd(), 'data', 'runtime', 'desktop-island-state.json');
    this.loadPersistedState();
  }

  public static getInstance(options?: { configPath?: string }): DesktopIslandControlService {
    if (!DesktopIslandControlService.instance) {
      DesktopIslandControlService.instance = new DesktopIslandControlService(options);
    }
    return DesktopIslandControlService.instance;
  }

  public getState(): Readonly<DesktopIslandState> {
    return { ...this.state };
  }

  public show(): DesktopIslandState {
    this.state = { ...this.state, visible: true };
    this.persistState();
    return this.getState();
  }

  public hide(): DesktopIslandState {
    this.state = { ...this.state, visible: false };
    this.persistState();
    return this.getState();
  }

  public toggle(): DesktopIslandState {
    this.state = { ...this.state, visible: !this.state.visible };
    this.persistState();
    return this.getState();
  }

  public setMode(mode: DesktopIslandMode): DesktopIslandState {
    this.state = { ...this.state, mode };
    this.persistState();
    return this.getState();
  }

  public setHotkey(hotkey: string): DesktopIslandState {
    const clean = hotkey.trim();
    if (!clean) throw new Error('Hotkey chord cannot be empty.');
    this.state = { ...this.state, hotkey: clean };
    this.persistState();
    return this.getState();
  }

  public setAutoListenMic(enabled: boolean): DesktopIslandState {
    this.state = { ...this.state, autoListenMic: enabled };
    this.persistState();
    return this.getState();
  }

  public setAutoInspectScreen(enabled: boolean): DesktopIslandState {
    this.state = { ...this.state, autoInspectScreen: enabled };
    this.persistState();
    return this.getState();
  }

  public triggerShortcut(payload: ShortcutTriggerPayload): {
    envelope: string;
    shouldOpenMic: boolean;
    islandState: DesktopIslandState;
  } {
    const timestamp = new Date().toISOString();
    let promptText = '';

    if (payload.selectedText && payload.selectedText.trim()) {
      promptText = `[Context: Selected Text]\n"${payload.selectedText.trim()}"\n\n`;
    }

    if (payload.audioTranscript && payload.audioTranscript.trim()) {
      promptText += payload.audioTranscript.trim();
    } else if (payload.intentHint && payload.intentHint.trim()) {
      promptText += payload.intentHint.trim();
    }

    this.state = {
      ...this.state,
      visible: true,
      activePromptBuffer: promptText.trim() || undefined,
      lastTriggeredAt: timestamp,
    };

    return {
      envelope: promptText.trim(),
      shouldOpenMic: payload.triggerMode === 'voice' || this.state.autoListenMic,
      islandState: this.getState(),
    };
  }

  private loadPersistedState(): void {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null) {
          this.state = {
            ...this.state,
            visible: typeof parsed.visible === 'boolean' ? parsed.visible : this.state.visible,
            mode: ['strip', 'panel', 'pinned'].includes(parsed.mode) ? parsed.mode : this.state.mode,
            hotkey: typeof parsed.hotkey === 'string' ? parsed.hotkey : this.state.hotkey,
            autoListenMic: typeof parsed.autoListenMic === 'boolean' ? parsed.autoListenMic : this.state.autoListenMic,
            autoInspectScreen: typeof parsed.autoInspectScreen === 'boolean' ? parsed.autoInspectScreen : this.state.autoInspectScreen,
          };
        }
      }
    } catch (err: unknown) {
      logger.warn('[DesktopIslandControlService] Failed to load persisted state', err);
    }
  }

  private persistState(): void {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.configPath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (err: unknown) {
      logger.warn('[DesktopIslandControlService] Failed to persist state', err);
    }
  }
}
