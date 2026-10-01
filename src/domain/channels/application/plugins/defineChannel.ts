import crypto from 'node:crypto';
import type {
  SurfacePlatformDescriptor,
  SurfaceReadinessResult,
} from '../../../../gateways/ChannelGatewayRegistry.js';
import {
  ChannelDeliveryLedgerService,
  defaultChannelDeliveryLedgerService,
} from '../../../../channels/ledger/ChannelDeliveryLedgerService.js';
import { ChannelCapabilityEvidenceStore } from '../../../../channels/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  registerSurfaceProfile,
  resolveSurfaceProfileForChannel,
} from '../../../surface/application/surface-affordance/SurfaceProfileRegistry.js';
import type {
  SurfaceAffordanceMap,
  SurfaceProfile,
  SurfaceProfilePresetId,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export interface DefineChannelOptions {
  id: string;
  label?: string;
  isPublicSurface?: boolean;
  maxMessageLength?: number;
  supportsMedia?: boolean;
  supportsInteractiveApprovals?: boolean;
  preset?: SurfaceProfilePresetId;
  affordances?: SurfaceAffordanceMap;
  metadata?: Record<string, unknown>;
  ledgerService?: ChannelDeliveryLedgerService;
  evidenceStore?: ChannelCapabilityEvidenceStore;
  send: (
    target: string,
    content: string | Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => Promise<unknown>;
  probe?: (env?: Record<string, string | undefined>) => Promise<SurfaceReadinessResult>;
}

export interface DefinedChannel extends SurfacePlatformDescriptor {
  readonly descriptor: SurfacePlatformDescriptor;
  readonly profile: SurfaceProfile;
  readonly send: (
    target: string,
    content: string | Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => Promise<unknown>;
}

export function defineChannel(options: DefineChannelOptions): DefinedChannel {
  const id = String(options.id || '').trim().toLowerCase();
  if (!id) {
    throw new Error('defineChannel requires a non-empty id');
  }

  const label = options.label || id.charAt(0).toUpperCase() + id.slice(1);
  const ledger = options.ledgerService ?? defaultChannelDeliveryLedgerService;
  const store = options.evidenceStore ?? ChannelCapabilityEvidenceStore.getInstance();

  let profile: SurfaceProfile;
  try {
    profile = registerSurfaceProfile({
      id,
      label,
      preset: options.preset ?? 'chat-basic',
      overrides: options.affordances ? { affordances: options.affordances } : undefined,
    });
  } catch {
    profile = resolveSurfaceProfileForChannel(id);
  }

  const maxMessageLength = options.maxMessageLength ?? profile.limits?.maxTextLength ?? 4000;
  const supportsMedia = options.supportsMedia ?? Boolean(profile.affordances?.attachment);
  const supportsInteractiveApprovals =
    options.supportsInteractiveApprovals ?? Boolean(profile.affordances?.inline_buttons);
  const isPublicSurface = options.isPublicSurface ?? false;

  const probeReadiness = async (env?: Record<string, string | undefined>): Promise<SurfaceReadinessResult> => {
    if (options.probe) {
      try {
        const result = await options.probe(env);
        if (!result.ready || result.mode === 'degraded' || result.status === 'warn' || result.status === 'fail') {
          store.recordDegradation({
            channelId: id,
            affordanceId: 'text',
            reason: result.reason || result.mode,
          });
        }
        return result;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        store.recordDegradation({
          channelId: id,
          affordanceId: 'text',
          reason: `Probe error: ${message}`,
        });
        return {
          ready: false,
          status: 'fail',
          mode: 'degraded',
          reason: `Readiness probe exception: ${message}`,
        };
      }
    }
    return { ready: true, status: 'pass', mode: 'live' };
  };

  const send = async (
    target: string,
    content: string | Record<string, unknown>,
    sendOptions?: Record<string, unknown>,
  ): Promise<unknown> => {
    const rawPayload = typeof content === 'string' ? content : JSON.stringify(content);
    const sha256 = crypto.createHash('sha256').update(rawPayload).digest('hex');

    try {
      const result = await options.send(target, content, sendOptions);
      ledger.record({
        channel: id,
        target,
        status: 'sent',
        reason: `Message delivered via channel "${id}"`,
        transport: 'native-api',
        confirmedDelivery: true,
        payload: { sha256, target },
      });
      return result;
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      ledger.record({
        channel: id,
        target,
        status: 'failed',
        reason: `Delivery failed: ${errorMessage}`,
        transport: 'native-api',
        confirmedDelivery: false,
        payload: { sha256, target, error: errorMessage },
      });
      store.recordDegradation({
        channelId: id,
        affordanceId: 'text',
        reason: `Send failed: ${errorMessage}`,
      });
      throw err;
    }
  };

  const descriptor: SurfacePlatformDescriptor = {
    id,
    label,
    category: 'channels',
    riskPosture: 'external-gated',
    isPublicSurface,
    maxMessageLength,
    supportsMedia,
    supportsInteractiveApprovals,
    probeReadiness,
    metadata: options.metadata,
    sensory: {
      modalities: supportsMedia
        ? ['streaming_text', 'file_transfer', 'headless_signals']
        : ['streaming_text', 'headless_signals'],
    },
  };

  return {
    ...descriptor,
    descriptor,
    profile,
    send,
  };
}
