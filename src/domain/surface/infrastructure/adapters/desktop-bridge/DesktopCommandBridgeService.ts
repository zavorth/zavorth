import {
  globalCommandRegistry,
  initializeBuiltinCommands,
  type UniversalCommandDescriptor,
} from '../../../../execution/infrastructure/commands/index.js';
import { logger } from '../../../../../logger.js';

export interface DesktopCommandEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly aliases: readonly string[];
  readonly group: string;
}

export class DesktopCommandBridgeService {
  constructor() {
    try {
      initializeBuiltinCommands();
    } catch (err: unknown) {
      logger.warn('[DesktopCommandBridgeService] Failed to initialize builtin commands:', err);
    }
  }

  public listCommands(): readonly DesktopCommandEntry[] {
    const descriptors: readonly UniversalCommandDescriptor[] = globalCommandRegistry.listAll();
    return descriptors.map((d) => ({
      id: d.id,
      name: d.slashAliases[0] ? (d.slashAliases[0].startsWith('/') ? d.slashAliases[0] : `/${d.slashAliases[0]}`) : `/${d.id}`,
      description: d.description,
      aliases: d.slashAliases.map((a) => (a.startsWith('/') ? a : `/${a}`)),
      group: d.group,
    }));
  }

  public async executeCommand(input: {
    command: string;
    args?: Readonly<Record<string, unknown>>;
    sessionId?: string;
  }): Promise<{ ok: boolean; output: string }> {
    const cleanCmd = input.command.replace(/^\//, '').trim();

    try {
      const result = await globalCommandRegistry.executeByAlias(cleanCmd, input.args ? { ...input.args } : {}, {
        sessionId: input.sessionId || 'desktop-session',
        channel: 'desktop',
        userId: 'desktop-operator',
      });

      return {
        ok: result.success,
        output: result.formattedOutput || result.message || (result.success ? 'Command executed successfully.' : (result.error || 'Command execution failed.')),
      };
    } catch (err: unknown) {
      logger.error(`[DesktopCommandBridgeService] Error executing command /${cleanCmd}:`, err);
      return { ok: false, output: `Execution failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
}
