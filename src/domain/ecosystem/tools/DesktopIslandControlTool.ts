import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  DesktopIslandControlService,
  type DesktopIslandMode,
} from '../../surface/experience/DesktopIslandControlService.js';
import { logger } from '../../../logger.js';

export class DesktopIslandControlTool extends BaseTool {
  public readonly name = 'desktop_island_control';

  public readonly description =
    'Controls the Zavorth Desktop Dynamic Island floating window. Allows the agent to show, hide, toggle, change display mode (strip/panel/pinned), update global hotkeys, or configure hands-free voice and screen triggers via natural chat commands.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['show', 'hide', 'toggle', 'get_state', 'set_mode', 'set_hotkey', 'configure'],
        description: 'Island control action to perform.',
      },
      mode: {
        type: 'string',
        enum: ['strip', 'panel', 'pinned'],
        description: 'Display mode when action is "set_mode" or "configure".',
      },
      hotkey: {
        type: 'string',
        description: 'Global shortcut chord (e.g. "CommandOrControl+Shift+Space", "CommandOrControl+Alt+Space", "F8").',
      },
      auto_listen_mic: {
        type: 'boolean',
        description: 'Whether the island automatically activates microphone on shortcut press.',
      },
      auto_inspect_screen: {
        type: 'boolean',
        description: 'Whether visual screen inspection is enabled for "see my screen" triggers.',
      },
    },
    required: ['action'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || 'get_state').trim().toLowerCase();
    const service = DesktopIslandControlService.getInstance();

    try {
      switch (action) {
        case 'show': {
          const state = service.show();
          return JSON.stringify({ ok: true, status: 'shown', state }, null, 2);
        }

        case 'hide': {
          const state = service.hide();
          return JSON.stringify({ ok: true, status: 'hidden', state }, null, 2);
        }

        case 'toggle': {
          const state = service.toggle();
          return JSON.stringify({ ok: true, status: state.visible ? 'shown' : 'hidden', state }, null, 2);
        }

        case 'get_state': {
          const state = service.getState();
          return JSON.stringify({ ok: true, state }, null, 2);
        }

        case 'set_mode': {
          const mode = String(args.mode || '').trim().toLowerCase() as DesktopIslandMode;
          if (!['strip', 'panel', 'pinned'].includes(mode)) {
            throw new Error('mode must be one of: "strip", "panel", "pinned".');
          }
          const state = service.setMode(mode);
          return JSON.stringify({ ok: true, status: 'mode_updated', state }, null, 2);
        }

        case 'set_hotkey': {
          const hotkey = String(args.hotkey || '').trim();
          if (!hotkey) throw new Error('"hotkey" chord is required.');
          const state = service.setHotkey(hotkey);
          return JSON.stringify({ ok: true, status: 'hotkey_updated', state }, null, 2);
        }

        case 'configure': {
          if (typeof args.mode === 'string' && ['strip', 'panel', 'pinned'].includes(args.mode)) {
            service.setMode(args.mode as DesktopIslandMode);
          }
          if (typeof args.hotkey === 'string' && args.hotkey.trim()) {
            service.setHotkey(args.hotkey.trim());
          }
          if (typeof args.auto_listen_mic === 'boolean') {
            service.setAutoListenMic(args.auto_listen_mic);
          }
          if (typeof args.auto_inspect_screen === 'boolean') {
            service.setAutoInspectScreen(args.auto_inspect_screen);
          }
          const state = service.getState();
          return JSON.stringify({ ok: true, status: 'configured', state }, null, 2);
        }

        default:
          throw new Error(`Unknown desktop island action: "${action}".`);
      }
    } catch (error: unknown) {
      logger.error('[DesktopIslandControlTool] Execution error', error);
      return serializeToolFailure(
        buildToolExecutionFailure({
          error,
          code: 'VALIDATION_ERROR',
          operation: `island ${action}`,
        }),
      );
    }
  }
}
