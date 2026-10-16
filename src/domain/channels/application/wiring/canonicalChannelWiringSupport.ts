/**
 * Canonical channel wiring support (Phase C4.6 tier-1 wiring swap).
 *
 * Shared production dependency binding for the canonical channel transports
 * (SlackChannel / DiscordChannel / WhatsAppChannel), mirroring the Telegram
 * C4.1 binding contract:
 * - surfaceOps:       the canonical surface-ops resolver binding
 * - centralRuntime:   late-bound to the ServiceRegistry composition
 *                     (the token is composed after the gateway factories
 *                     run, so calls resolve the shared runtime on first
 *                     use and fail soft when composition has not happened)
 * - barrier:          the production AgentActionBarrier over the persisted
 *                     SqliteTurnControlStore
 * - runtimeEventBus:  the shared channel progress runtime bridge bound
 *                     through the shared ChannelRuntimeEventBusPort
 */

import { AgentActionBarrier } from '../../../../domain/agent-control/AgentActionBarrier.js';
import { SqliteTurnControlStore } from '../../../../domain/agent-control/SqliteTurnControlStore.js';
import { resolveChannelSurfaceOps } from '../surface-ports/ChannelSurfaceOpsResolver.js';
import type { ChannelRuntimeEventBusPort } from '../../domain/ports/ChannelRuntimeEventBusPort.js';
import type { CentralChannelRuntimeContract } from '../../infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { AgentRunRuntimeEventType } from '../../../../runtime/agent/index.js';
import { ChannelProgressRuntimeBridgeService } from '../../../../services/ChannelProgressRuntimeBridgeService.js';
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';

/** Core-owned dependencies shared by every canonical channel facade. */
export interface CanonicalChannelCoreDeps {
  readonly surfaceOps: ReturnType<typeof resolveChannelSurfaceOps>;
  readonly centralRuntime: CentralChannelRuntimeContract;
  readonly barrier: AgentActionBarrier;
  readonly runtimeEventBus: ChannelRuntimeEventBusPort;
}

/** Builds the canonical core dependency set consumed by the channel facades. */
export function createCanonicalChannelCoreDeps(): CanonicalChannelCoreDeps {
  return {
    surfaceOps: resolveChannelSurfaceOps(),
    centralRuntime: createCentralRuntimeLateBinding(),
    barrier: new AgentActionBarrier(new SqliteTurnControlStore()),
    runtimeEventBus: createChannelProgressEventBus(),
  };
}

/**
 * Late-bound central runtime binding. The CentralChannelRuntime token is
 * composed by registerSurfaceRuntimeFactories AFTER the gateway factories
 * run, so every channel call resolves the shared runtime lazily and fails
 * soft (never throws) when composition has not happened yet.
 *
 * The canonical channels only call `receiveCanonicalEvent` / `sendReply`;
 * the remaining contract members resolve through the shared runtime once
 * composed. The structural cast mirrors the Telegram C4.1 late binding
 * (which types the same seam as a Pick) and disappears when the reply spine
 * migrates onto the canonical channels.
 */
function createCentralRuntimeLateBinding(): CentralChannelRuntimeContract {
  const resolveRuntime = (): CentralChannelRuntimeContract | null => {
    if (!ServiceRegistry.has(ServiceTokens.CentralChannelRuntime)) {
      return null;
    }
    return ServiceRegistry.get(ServiceTokens.CentralChannelRuntime) as CentralChannelRuntimeContract;
  };
  const binding: Pick<CentralChannelRuntimeContract, 'receiveCanonicalEvent' | 'sendReply'> = {
    receiveCanonicalEvent: (event) => {
      const runtime = resolveRuntime();
      if (!runtime) {
        return Promise.resolve({ handled: false, status: 'skipped' });
      }
      return runtime.receiveCanonicalEvent(event);
    },
    sendReply: (session, response) => {
      const runtime = resolveRuntime();
      if (!runtime) {
        return Promise.resolve({
          ok: false,
          channelId: session.channelId,
          status: 'failed',
          error: 'CentralChannelRuntime not composed yet.',
          timestamp: new Date().toISOString(),
        });
      }
      return runtime.sendReply(session, response);
    },
  };
  return binding as unknown as CentralChannelRuntimeContract;
}

/** Shared channel progress runtime bridge exposed as the canonical port. */
function createChannelProgressEventBus(): ChannelRuntimeEventBusPort {
  const bridge = new ChannelProgressRuntimeBridgeService();
  return {
    emit: (type: string, payload?: Record<string, unknown>) =>
      bridge.emit(type as AgentRunRuntimeEventType, payload),
  } satisfies ChannelRuntimeEventBusPort;
}
