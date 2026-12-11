import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../ecosystem/application/contracts/SelfConfigSubsystemContract.js';
import type { ChannelTransportLimits, ChannelTransportPreset } from '../../contracts/ChannelTransportContracts.js';
import { UniversalChannelTransportService } from './UniversalChannelTransportService.js';

/**
 * Subsystem exposing channel transport configuration, throttling, and chunk limits
 * to meta-tools (such as SystemConfigTool and agent self-modification).
 */
export class ChannelTransportSubsystem implements SelfConfigSubsystem {
  public readonly id = 'channel-transport';
  public readonly sensitivity = 'normal' as const;

  constructor(
    private readonly transportService: UniversalChannelTransportService = UniversalChannelTransportService.getInstance(),
  ) {}

  public describe(): SelfConfigDescription {
    return {
      summary: 'Channel message transport, safe markdown chunking, and live-edit rate-limit buffer settings.',
      state: {
        channels: this.transportService.getAllLimits(),
      },
      changeSchema: {
        type: 'object',
        properties: {
          channel: {
            type: 'string',
            description: 'Target channel identifier (e.g. telegram, discord, slack, whatsapp).',
          },
          preset: {
            type: 'string',
            enum: ['safe', 'balanced', 'fast'],
            description: 'High-level transport preset to apply without specifying raw numbers.',
          },
          maxChunkLength: {
            type: 'integer',
            minimum: 100,
            description: 'Maximum allowable characters per delivered message chunk.',
          },
          minLiveEditIntervalMs: {
            type: 'integer',
            minimum: 100,
            description: 'Minimum delay in milliseconds between consecutive edits/live updates.',
          },
        },
        required: ['channel'],
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const channel = String(change.channel || '').trim();

    if (!channel) {
      errors.push('channel is required and must be a non-empty string.');
    }

    if (change.preset !== undefined) {
      const preset = String(change.preset);
      if (!['safe', 'balanced', 'fast'].includes(preset)) {
        errors.push('preset must be one of: safe, balanced, fast.');
      }
    }

    if (change.maxChunkLength !== undefined) {
      const val = Number(change.maxChunkLength);
      if (!Number.isInteger(val) || val <= 0) {
        errors.push('maxChunkLength must be a positive integer.');
      }
    }

    if (change.minLiveEditIntervalMs !== undefined) {
      const val = Number(change.minLiveEditIntervalMs);
      if (!Number.isInteger(val) || val <= 0) {
        errors.push('minLiveEditIntervalMs must be a positive integer.');
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid transport configuration: ${validation.errors.join(', ')}`);
    }

    const channel = String(change.channel).toLowerCase().trim();

    if (change.preset) {
      this.transportService.applyChannelPreset(channel, change.preset as ChannelTransportPreset);
    }

    const partialUpdates: Record<string, number> = {};
    if (change.maxChunkLength !== undefined) {
      partialUpdates.maxChunkLength = Number(change.maxChunkLength);
    }
    if (change.minLiveEditIntervalMs !== undefined) {
      partialUpdates.minLiveEditIntervalMs = Number(change.minLiveEditIntervalMs);
    }

    if (Object.keys(partialUpdates).length > 0) {
      this.transportService.updateChannelLimits(channel, partialUpdates);
    }

    return {
      channel,
      updatedLimits: this.transportService.getChannelLimits(channel),
    };
  }

  public snapshot(): Record<string, unknown> {
    return {
      channels: this.transportService.getAllLimits(),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (snapshot && typeof snapshot.channels === 'object') {
      this.transportService.restoreAllLimits(snapshot.channels as Record<string, ChannelTransportLimits>);
    }
  }

  public healthcheck(): boolean {
    return true;
  }
}
