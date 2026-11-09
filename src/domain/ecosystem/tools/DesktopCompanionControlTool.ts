import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  DesktopCompanionControlService,
  type DesktopCompanionPhase,
} from '../../surface/experience/DesktopCompanionControlService.js';
import { logger } from '../../../logger.js';

export class DesktopCompanionControlTool extends BaseTool {
  public readonly name = 'desktop_companion_control';

  public readonly description =
    'Controls the Sovereign Floating Companion Surface (Alt+Space). Allows the agent to enable, disable, toggle, inspect state, change the global shortcut accelerator chord, or configure initial launch phase via natural chat commands.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [
          'get_state',
          'set_enabled',
          'set_shortcut',
          'set_initial_phase',
          'show',
          'hide',
          'toggle',
          'configure',
        ],
        description: 'Action to perform on the Floating Companion surface.',
      },
      enabled: {
        type: 'boolean',
        description: 'Whether the Companion surface and its global shortcut are enabled or disabled.',
      },
      shortcut: {
        type: 'string',
        description: 'Global shortcut accelerator chord (e.g. "Alt+Space", "CommandOrControl+Shift+Space", "Alt+F1").',
      },
      initial_phase: {
        type: 'string',
        enum: ['listening', 'composer'],
        description: 'Default view mode on summon ("listening" for voice pill, "composer" for full text input).',
      },
    },
    required: ['action'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || 'get_state').trim().toLowerCase();
    const service = DesktopCompanionControlService.getInstance();

    try {
      switch (action) {
        case 'get_state': {
          const state = service.getState();
          return JSON.stringify({ ok: true, state }, null, 2);
        }

        case 'set_enabled': {
          if (typeof args.enabled !== 'boolean') {
            throw new Error('"enabled" boolean argument is required for set_enabled action.');
          }
          const state = service.setEnabled(args.enabled);
          return JSON.stringify({
            ok: true,
            status: args.enabled ? 'companion_enabled' : 'companion_disabled',
            state,
          }, null, 2);
        }

        case 'set_shortcut': {
          const shortcut = String(args.shortcut || '').trim();
          if (!shortcut) {
            throw new Error('"shortcut" accelerator chord is required for set_shortcut action.');
          }
          const state = service.setShortcut(shortcut);
          return JSON.stringify({ ok: true, status: 'shortcut_updated', state }, null, 2);
        }

        case 'set_initial_phase': {
          const phase = String(args.initial_phase || '').trim().toLowerCase() as DesktopCompanionPhase;
          if (phase !== 'listening' && phase !== 'composer') {
            throw new Error('initial_phase must be either "listening" or "composer".');
          }
          const state = service.setInitialPhase(phase);
          return JSON.stringify({ ok: true, status: 'initial_phase_updated', state }, null, 2);
        }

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
          return JSON.stringify({
            ok: true,
            status: state.visible ? 'shown' : 'hidden',
            state,
          }, null, 2);
        }

        case 'configure': {
          if (typeof args.enabled === 'boolean') {
            service.setEnabled(args.enabled);
          }
          if (typeof args.shortcut === 'string' && args.shortcut.trim()) {
            service.setShortcut(args.shortcut.trim());
          }
          if (typeof args.initial_phase === 'string' && ['listening', 'composer'].includes(args.initial_phase)) {
            service.setInitialPhase(args.initial_phase as DesktopCompanionPhase);
          }
          const state = service.getState();
          return JSON.stringify({ ok: true, status: 'configured', state }, null, 2);
        }

        default:
          throw new Error(`Unknown companion control action "${action}".`);
      }
    } catch (error) {
      logger.error('[DesktopCompanionControlTool] Execution error', error);
      return JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }, null, 2);
    }
  }
}
