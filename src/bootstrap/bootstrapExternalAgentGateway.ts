/**
 * Bootstrap wiring for the External Agent Gateway.
 *
 * This connects the COMPLETE external agent system (transport negotiation,
 * isolation, session resume, credential grants) into the Zavorth runtime.
 * The gateway is registered in the ServiceRegistry so every consumer
 * (tools, executors, orchestrators) resolves through the central system
 * instead of instantiating vendor-specific executors.
 */

import { ExternalAgentTransportAdapterRegistry } from '../application/external-agents/ExternalAgentTransportAdapterRegistry.js';
import type { ZavorthExternalAgentGatewayService } from '../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { getSharedExternalAgentGateway } from '../domain/execution/application/ExternalAgentGatewayCompositionRoot.js';
import { DEFAULT_EXTERNAL_AGENT_PROFILES } from '../application/external-agents/DefaultExternalAgentProfiles.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { logger } from '../logger.js';

export interface ExternalAgentGatewayBootstrap {
  readonly transportRegistry: ExternalAgentTransportAdapterRegistry;
  readonly gateway: ZavorthExternalAgentGatewayService;
}

/**
 * Boots the external agent gateway: creates the transport adapter registry,
 * instantiates the gateway service, registers default agent profiles, and
 * exposes everything through the central ServiceRegistry.
 */
export function bootstrapExternalAgentGateway(): ExternalAgentGatewayBootstrap {
  const stageStartedAt = Date.now();
  const markStage = (label: string): void => {
    logger.info(`[BOOT-TIMING] external-agent-gateway/${label} ${Date.now() - stageStartedAt}ms`);
  };
  const transportRegistry = new ExternalAgentTransportAdapterRegistry();
  const gateway = getSharedExternalAgentGateway({
    projectRoot: process.cwd(),
  });
  markStage('shared-gateway');

  registerDefaultProfiles(gateway);
  markStage('default-profiles');
  registerInServiceRegistry(transportRegistry, gateway);

  logger.info(
    `[BOOT] external-agent-gateway ready (${DEFAULT_EXTERNAL_AGENT_PROFILES.length} default profiles, transport kinds: ${transportRegistry.listKinds().join(', ') || 'none'})`,
  );

  return { transportRegistry, gateway };
}

function registerDefaultProfiles(gateway: ZavorthExternalAgentGatewayService): void {
  for (const input of DEFAULT_EXTERNAL_AGENT_PROFILES) {
    try {
      const receipt = gateway.registerProfile(input);
      if (receipt.status === 'approval-required') {
        logger.warn(`[BOOT] external-agent-gateway: profile '${input.id}' requires explicit approval; skipping.`);
      }
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(`[BOOT] external-agent-gateway: profile '${input.id}' registration skipped: ${reason}`);
    }
  }
}

function registerInServiceRegistry(
  transportRegistry: ExternalAgentTransportAdapterRegistry,
  gateway: ZavorthExternalAgentGatewayService,
): void {
  try {
    ServiceRegistry.register(
      ServiceTokens.ExternalAgentTransportAdapterRegistry as never,
      transportRegistry,
    );
    ServiceRegistry.register(
      ServiceTokens.ExternalAgentGateway as never,
      gateway,
    );
  } catch {
    logger.warn('[BOOT] external-agent-gateway: ServiceRegistry tokens not yet defined; gateway accessible via return value only.');
  }
}
