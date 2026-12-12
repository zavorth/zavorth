/**
 * GatewayRoomGroupManageTool — PluginCapabilityTool for the LLM to operate
 * rooms through the gateway.
 *
 * This tool is registered in the ZavorthToolRuntimeOrchestrator and exposes a
 * single `group_manage` operation that accepts:
 *  - op: 'create' | 'invite' | 'set_leader' | 'set_policy' | 'send'
 *  - groupId: room id (required except for create)
 *  - params: per-operation parameters
 *
 * All operations run through the existing control-socket handlers (no
 * parallel path) and are audited in GatewayRoomGroupManageService.
 */
import { PluginCapabilityTool } from '../../../domain/ecosystem/tools/PluginCapabilityTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { GatewayRoomGroupManageOp, GatewayRoomGroupManageResult } from './GatewayRoomGroupManageService.js';

export type GatewayRoomGroupManageToolInput = {
  op?: GatewayRoomGroupManageOp;
  groupId?: string;
  actorSessionId?: string;
  params?: Record<string, unknown>;
  execute: (op: GatewayRoomGroupManageOp, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const VALID_GROUP_MANAGE_OPS: ReadonlySet<GatewayRoomGroupManageOp> = new Set([
  'create',
  'invite',
  'set_leader',
  'set_policy',
  'send',
]);

export class GatewayRoomGroupManageTool extends PluginCapabilityTool {
  private readonly runOp: GatewayRoomGroupManageToolInput['execute'];
  private readonly actorSessionId: string;

  constructor(options: GatewayRoomGroupManageToolInput) {
    super({
      name: 'group_manage',
      description:
        'Operates a Zavorth room (group). Operations: create (create a new room), ' +
        'invite (add a member to a room), set_leader (set the room leader, ' +
        'requires policy=lead), set_policy (change room routing policy), ' +
        'send (send a message to the room on behalf of the group).',
      execute: async (args: Record<string, unknown>) => this.execute(args),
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
    this.runOp = options.execute;
    this.actorSessionId = options.actorSessionId ?? '';
  }

  public override async execute(args: Record<string, unknown>): Promise<string> {
    const rawOp = String(args.op || '');
    const groupId = String(args.groupId || '');
    const params = (args.params || {}) as Record<string, unknown>;

    if (!rawOp || !VALID_GROUP_MANAGE_OPS.has(rawOp as GatewayRoomGroupManageOp)) {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'op is required (create, invite, set_leader, set_policy, send)',
      });
    }
    const op = rawOp as GatewayRoomGroupManageOp;

    if (!groupId && op !== 'create') {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'groupId is required for all operations except create.',
      });
    }

    const actorSessionId = String(args.actorSessionId || this.actorSessionId || '').trim();
    if (!actorSessionId) {
      return JSON.stringify({
        ok: false,
        op: 'group_manage',
        groupId,
        error: 'actorSessionId is required.',
      });
    }

    try {
      const result = await this.runOp(op, {
        ...params,
        actorSessionId,
        ...(groupId ? { groupId } : {}),
      });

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
