/**
 * ExternalAgentGatewayCompositionRoot (Phase P1.a) — single composition
 * root for the external agent gateway.
 *
 * Every consumer surface (agent_manager tool, Telegram ops, web routes,
 * host routes) resolves the SAME managed gateway instance here instead of
 * creating ad-hoc `new ZavorthExternalAgentGatewayService()` copies. The
 * first call initializes the shared instance (first-wins: later options
 * are ignored by design — one instance, one configuration); all
 * subsequent calls return that same instance. Session state lives in
 * SQLite files, so instance identity is what prevents in-process queue and
 * telemetry fragmentation across surfaces.
 */
import {
  ZavorthExternalAgentGatewayService,
  type ZavorthExternalAgentGatewayRuntime,
} from './ZavorthExternalAgentGatewayService.js';
import { createDefaultAgentWorkflowQueueStore } from '../infrastructure/agent/AgentRuntimeStoreFactory.js';
import { ExternalAgentInvocationQueueAdapter } from '../../../shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';

let sharedGateway: ZavorthExternalAgentGatewayService | null = null;

export function getSharedExternalAgentGateway(
  runtime: ZavorthExternalAgentGatewayRuntime = {},
): ZavorthExternalAgentGatewayService {
  if (!sharedGateway) {
    const queueAdapter = runtime.queueAdapter || (runtime.cliAsyncService
      ? undefined
      : new ExternalAgentInvocationQueueAdapter(createDefaultAgentWorkflowQueueStore()));
    sharedGateway = new ZavorthExternalAgentGatewayService({
      ...runtime,
      queueAdapter,
    });
  }
  return sharedGateway;
}

/** Test-only seam: drops the shared instance so the next call re-creates it. */
export function resetSharedExternalAgentGatewayForTests(): void {
  sharedGateway = null;
}
