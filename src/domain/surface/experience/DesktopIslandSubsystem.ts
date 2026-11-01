import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../ecosystem/application/contracts/SelfConfigSubsystemContract.js';
import {
  DesktopIslandControlService,
  type DesktopIslandMode,
  type DesktopIslandState,
} from './DesktopIslandControlService.js';

export class DesktopIslandSubsystem implements SelfConfigSubsystem {
  public readonly id = 'desktop-island';
  public readonly sensitivity = 'normal' as const;

  constructor(
    private readonly service: DesktopIslandControlService = DesktopIslandControlService.getInstance(),
  ) {}

  public describe(): SelfConfigDescription {
    return {
      summary: 'Desktop Dynamic Island, floating dock visibility, global hotkeys, and hands-free interaction settings.',
      state: this.service.getState(),
      changeSchema: {
        type: 'object',
        properties: {
          visible: {
            type: 'boolean',
            description: 'Whether the desktop island floating interface is visible or hidden.',
          },
          mode: {
            type: 'string',
            enum: ['strip', 'panel', 'pinned'],
            description: 'Display mode of the island: minimal strip, expanded panel, or pinned.',
          },
          hotkey: {
            type: 'string',
            description: 'Global keyboard shortcut chord to summon or toggle the island (e.g. CommandOrControl+Shift+Space, F8).',
          },
          autoListenMic: {
            type: 'boolean',
            description: 'If true, summoning the island immediately opens microphone for voice transcription.',
          },
          autoInspectScreen: {
            type: 'boolean',
            description: 'If true, enables automatic native visual screen capture when user requests visual inspection.',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.visible !== undefined && typeof change.visible !== 'boolean') {
      errors.push('visible must be a boolean.');
    }

    if (change.mode !== undefined) {
      const mode = String(change.mode).toLowerCase();
      if (!['strip', 'panel', 'pinned'].includes(mode)) {
        errors.push('mode must be one of: "strip", "panel", "pinned".');
      }
    }

    if (change.hotkey !== undefined) {
      if (typeof change.hotkey !== 'string' || !change.hotkey.trim()) {
        errors.push('hotkey must be a non-empty string.');
      }
    }

    if (change.autoListenMic !== undefined && typeof change.autoListenMic !== 'boolean') {
      errors.push('autoListenMic must be a boolean.');
    }

    if (change.autoInspectScreen !== undefined && typeof change.autoInspectScreen !== 'boolean') {
      errors.push('autoInspectScreen must be a boolean.');
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid desktop-island configuration: ${validation.errors?.join('; ')}`);
    }

    const applied: Record<string, unknown> = {};

    if (typeof change.visible === 'boolean') {
      if (change.visible) {
        this.service.show();
      } else {
        this.service.hide();
      }
      applied.visible = change.visible;
    }

    if (typeof change.mode === 'string') {
      this.service.setMode(change.mode.toLowerCase() as DesktopIslandMode);
      applied.mode = change.mode.toLowerCase();
    }

    if (typeof change.hotkey === 'string' && change.hotkey.trim()) {
      this.service.setHotkey(change.hotkey.trim());
      applied.hotkey = change.hotkey.trim();
    }

    if (typeof change.autoListenMic === 'boolean') {
      this.service.setAutoListenMic(change.autoListenMic);
      applied.autoListenMic = change.autoListenMic;
    }

    if (typeof change.autoInspectScreen === 'boolean') {
      this.service.setAutoInspectScreen(change.autoInspectScreen);
      applied.autoInspectScreen = change.autoInspectScreen;
    }
    return applied;
  }

  public snapshot(): Record<string, unknown> {
    return {
      state: this.service.getState(),
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    if (snapshot && typeof snapshot.state === 'object' && snapshot.state !== null) {
      const st = snapshot.state as Partial<DesktopIslandState>;
      if (typeof st.visible === 'boolean') {
        if (st.visible) this.service.show();
        else this.service.hide();
      }
      if (st.mode) this.service.setMode(st.mode);
      if (st.hotkey) this.service.setHotkey(st.hotkey);
      if (typeof st.autoListenMic === 'boolean') this.service.setAutoListenMic(st.autoListenMic);
      if (typeof st.autoInspectScreen === 'boolean') this.service.setAutoInspectScreen(st.autoInspectScreen);
    }
  }
}
