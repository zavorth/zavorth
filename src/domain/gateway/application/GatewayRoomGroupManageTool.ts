/**
 * GatewayRoomGroupManageTool — PluginCapabilityTool para o LLM operar a sala
 * pelo gateway.
 *
 * Esta tool é registrada no ZavorthToolRuntimeOrchestrator e expõe uma única
 * operação `group_manage` que aceita:
 *  - op: 'create' | 'invite' | 'set_leader' | 'set_policy' | 'send'
 *  - groupId: id da sala (obrigatório exceto para create)
 *  - params: parâmetros específicos de cada operação
 *
 * Todas as operações são executadas através dos handlers existentes do control
 * socket (sem caminho paralelo) e auditadas no GatewayRoomGroupManageService.
 */
import { PluginCapabilityTool } from '../../../domain/ecosystem/tools/PluginCapabilityTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { GatewayRoomGroupManageOp, GatewayRoomGroupManageResult } from './GatewayRoomGroupManageService.js';

export type GatewayRoomGroupManageToolInput = {
  op: GatewayRoomGroupManageOp;
  groupId?: string;
  actorSessionId?: string;
  params: Record<string, unknown>;
  execute: (op: GatewayRoomGroupManageOp, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

export class GatewayRoomGroupManageTool extends PluginCapabilityTool {
  private readonly execute: GatewayRoomGroupManageToolInput['execute'];
  private readonly actorSessionId: string;

  constructor(options: GatewayRoomGroupManageToolInput) {
    super({
      name: 'group_manage',
      description:
        'Operates a Zavorth room (group). Operations: create (create a new room), ' +
        'invite (add a member to a room), set_leader (set the room leader, ' +
        'requires policy=lead), set_policy (change room routing policy), ' +
        'send (send a message to the room on behalf of the group).',
      execute: options.execute,
      parameters: {
        type: 'object',
        properties: {
          op: {
            type: 'string',
            description:
              'The operation to perform: create, invite, set_leader, set_policy, or send.',
            enum: ['create', 'invite', 'set_leader', 'set_policy', 'send'],
          },
          groupId: {
            type: 'string',
            description:
              'The ID of the room (group) to operate on. Required for all operations except create.',
          },
          params: {
            type: 'object',
            description:
              'Operation-specific parameters. See each op for details.',
          },
        },
        required: ['op', 'params'],
      },
    });
    this.execute = options.execute;
    this.actorSessionId = options.actorSessionId ?? '';
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const op = String(args.op || '');
    const groupId = String(args.groupId || '');
    const params = (args.params || {}) as Record<string, unknown>;

    if (!op) {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'op is required (create, invite, set_leader, set_policy, send)',
      });
    }

    if (!groupId && op !== 'create') {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'groupId is required for all operations except create.',
      });
    }

    if (!this.actorSessionId) {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'actorSessionId is required.',
      });
    }

    try {
      const result = await this.execute(op, {
        ...params,
        ...(groupId ? { groupId } : {}),
      } as Record<string, unknown>);

      return JSON.stringify({
        ok: true,
        op,
        groupId,
        data: result,
      });
    } catch (error: unknown) {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  public getDefinition(): ToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      ...(this.metadata ? { metadata: { ...this.metadata } } : {}),
    };
  }
}
