import crypto from 'node:crypto';
import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import { CockpitDatabase } from '../../gateway/zavorth-gateway-control-socket/cockpit/CockpitDatabase.js';
import {
  CockpitDeviceRegistryAdapter,
  type CockpitCallerContext,
} from '../../gateway/zavorth-gateway-control-socket/cockpit/CockpitDeviceRegistryAdapter.js';

const devicePairingInputSchema = z.object({
  action: z.enum(['list', 'request', 'approve', 'reject', 'rename', 'remove', 'rotate_token']),
  requestId: z.string().trim().min(1).optional(),
  deviceId: z.string().trim().min(1).optional(),
  publicKey: z.string().trim().min(1).optional(),
  platform: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
  role: z.string().trim().min(1).optional(),
});

export interface DevicePairingToolOptions {
  readonly adapter?: CockpitDeviceRegistryAdapter;
  readonly callerContext?: CockpitCallerContext;
}

/**
 * Chat-first tool for managing trusted companion devices and pending pairing requests
 * without requiring separate technical screens.
 */
export class DevicePairingTool extends BaseTool {
  public readonly name = 'device_pairing';
  public readonly description =
    'Lists, initiates, approves, rejects, renames, removes, or rotates tokens for paired companion devices directly from chat.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'device-pairing',
      requiredTrustLevel: 'workspace_write',
      tags: ['pairing', 'devices', 'mobile', 'companion', 'security'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'request', 'approve', 'reject', 'rename', 'remove', 'rotate_token'],
        description: 'Device pairing lifecycle action to perform.',
      },
      requestId: {
        type: 'string',
        description: 'Pending pairing request ID (for approve/reject).',
      },
      deviceId: {
        type: 'string',
        description: 'Target device ID (for request/rename/remove/rotate_token).',
      },
      publicKey: {
        type: 'string',
        description: 'Optional device public key when initiating a pairing request.',
      },
      platform: {
        type: 'string',
        description: 'Optional device platform label (e.g. "ios", "android", "desktop").',
      },
      label: {
        type: 'string',
        description: 'Human-friendly label when renaming a paired device.',
      },
      role: {
        type: 'string',
        description: 'Device role (defaults to "operator").',
      },
    },
    required: ['action'],
  };

  private adapter: CockpitDeviceRegistryAdapter | null;
  private db: CockpitDatabase | null = null;
  private readonly callerContext: CockpitCallerContext;

  constructor(options: DevicePairingToolOptions = {}) {
    super();
    this.adapter = options.adapter ?? null;
    this.callerContext = options.callerContext ?? {
      scopes: ['operator.admin', 'operator.pairing', 'operator.write', 'operator.read'],
    };
  }

  private getAdapter(): CockpitDeviceRegistryAdapter {
    if (!this.adapter) {
      this.db = new CockpitDatabase();
      this.adapter = new CockpitDeviceRegistryAdapter({
        db: this.db,
        now: () => Date.now(),
      });
    }
    return this.adapter;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = devicePairingInputSchema.safeParse(args);
    if (!parsed.success) {
      return JSON.stringify({
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid device_pairing input.',
      });
    }

    const input = parsed.data;
    const adapter = this.getAdapter();

    switch (input.action) {
      case 'list': {
        const res = adapter.listDevices(this.callerContext);
        return JSON.stringify(res);
      }

      case 'request': {
        const deviceId = input.deviceId || `mobile-${crypto.randomUUID().slice(0, 8)}`;
        const publicKey = input.publicKey || crypto.randomBytes(32).toString('base64url');
        const res = adapter.requestPairing({
          deviceId,
          publicKey,
          platform: input.platform,
          role: input.role,
        });
        if (!res.ok) return JSON.stringify(res);
        const pairingUri = `zavorth://pair?requestId=${encodeURIComponent(res.result.requestId)}&deviceId=${encodeURIComponent(res.result.deviceId)}`;
        return JSON.stringify({
          ok: true,
          result: res.result,
          pairingUri,
        });
      }

      case 'approve': {
        if (!input.requestId) {
          return JSON.stringify({ ok: false, error: 'requestId is required for approve.' });
        }
        return JSON.stringify(adapter.approvePairing(input.requestId, this.callerContext));
      }

      case 'reject': {
        if (!input.requestId) {
          return JSON.stringify({ ok: false, error: 'requestId is required for reject.' });
        }
        return JSON.stringify(adapter.rejectPairing(input.requestId, this.callerContext));
      }

      case 'rename': {
        if (!input.deviceId || !input.label) {
          return JSON.stringify({ ok: false, error: 'deviceId and label are required for rename.' });
        }
        return JSON.stringify(
          adapter.renameDevice(input.deviceId, input.label, this.callerContext),
        );
      }

      case 'remove': {
        if (!input.deviceId) {
          return JSON.stringify({ ok: false, error: 'deviceId is required for remove.' });
        }
        return JSON.stringify(adapter.removeDevice(input.deviceId, this.callerContext));
      }

      case 'rotate_token': {
        if (!input.deviceId) {
          return JSON.stringify({ ok: false, error: 'deviceId is required for rotate_token.' });
        }
        return JSON.stringify(
          adapter.rotateToken(
            { deviceId: input.deviceId, role: input.role },
            this.callerContext,
          ),
        );
      }
    }
  }
}
