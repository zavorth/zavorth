import type {
  CommandExecutionContext,
  CommandExecutionResult,
  UniversalCommandDescriptor,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { getI18nService } from '../../../../../i18n/ZavorthI18nService.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../bootstrap/ServiceTokens.js';
import type { DistributedRelayControlService } from '../../../../../infrastructure/distributed/DistributedRelayControlService.js';

export interface DistributedRelayCommandArgs {
  readonly action?: 'connect' | 'disconnect' | 'status';
  readonly endpoint?: string;
  readonly token?: string;
  readonly [key: string]: unknown;
}

export type DistributedRelayCommandDeps = {
  readonly relayControl: Pick<DistributedRelayControlService, 'activate' | 'deactivate' | 'status'>;
  readonly ownerVerifier: { isOwnerOnSurface(input: { surface: string; platformActorRef: string }): boolean };
};

let cachedDefaultDeps: DistributedRelayCommandDeps | null = null;

function buildDefaultDeps(): DistributedRelayCommandDeps {
  return {
    relayControl: ServiceRegistry.get(ServiceTokens.DistributedRelayControlService),
    ownerVerifier: ServiceRegistry.get(ServiceTokens.ActorAccessService),
  };
}

/**
 * `/relay` — owner-gated, approval-required management of the fleet
 * distributed interceptor relay. Born centrally in the UniversalCommandRegistry
 * (like `/automation`) so every surface (chat/CLI/desktop/agent tools) can
 * reach it through the same governed pipeline. The owner gate is enforced by
 * C1 (isOwnerOnSurface); the connection is persisted in SQLite and restores
 * at boot (R2a). Importing this descriptor never builds services: defaults
 * resolve lazily on the first execution.
 */
export function createDistributedRelayCommandDescriptor(
  deps?: DistributedRelayCommandDeps,
): UniversalCommandDescriptor<DistributedRelayCommandArgs, unknown> {
  const resolveDeps = (): DistributedRelayCommandDeps =>
    deps ?? (cachedDefaultDeps ??= buildDefaultDeps());
  return {
    id: 'distributed.relay',
    name: 'Distributed Relay',
    description: 'Manages the fleet-wide interceptor relay connection: connect, disconnect, or inspect status.',
    toolName: 'manage_distributed_relay',
    slashAliases: ['/relay', 'relay'],
    group: 'general',
    riskLevel: 'sensitive_approval_required',
    requiresApproval: true,
    policyTags: ['governance', 'distributed', 'relay', 'fleet'],
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'The relay action: connect, disconnect, or status.',
          enum: ['connect', 'disconnect', 'status'],
        },
        endpoint: {
          type: 'string',
          description: 'Fleet policy endpoint (https required off-loopback).',
        },
        token: {
          type: 'string',
          description: 'Optional bearer token for the fleet endpoint (only delivered via config).',
        },
      },
    },
    execute: async (
      args: DistributedRelayCommandArgs,
      context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<unknown>> => {
      const i18n = getI18nService();
      const d = resolveDeps();
      const action = args.action || 'status';
      const surface = String(context?.channel || 'cli');
      const platformActorRef = String(context?.userId || 'unknown');

      const isOwner = d.ownerVerifier.isOwnerOnSurface({ surface, platformActorRef });
      if (!isOwner) {
        return {
          success: false,
          message: i18n.t('commands.relay.owner_required', {
            fallback: `Relay governance is restricted to the registered owner on ${surface}.`,
            vars: { surface },
          }),
          error: 'OWNER_REQUIRED',
        };
      }

      if (action === 'status') {
        const status = d.relayControl.status();
        return {
          success: true,
          message: i18n.t('commands.relay.status', {
            fallback: `Distributed relay: enabled=${status.enabled} attached=${status.attached} endpoint=${status.endpointUrl ?? 'none'} configuredAt=${status.configuredAt ?? 'never'}`,
            vars: {
              enabled: String(status.enabled),
              attached: String(status.attached),
              endpoint: String(status.endpointUrl ?? 'none'),
              configuredAt: String(status.configuredAt ?? 'never'),
            },
          }),
          data: status,
        };
      }

      if (action === 'connect') {
        const endpoint = String(args.endpoint || '').trim();
        if (!endpoint) {
          return {
            success: false,
            message: i18n.t('commands.relay.endpoint_required', {
              fallback: 'A fleet endpoint URL is required to connect (https required off-loopback).',
              vars: {},
            }),
            error: 'MISSING_ENDPOINT',
          };
        }
        const outcome = d.relayControl.activate({
          endpointUrl: endpoint,
          bearerToken: args.token as string | undefined,
          surface,
          platformActorRef,
        });
        return {
          success: outcome.ok,
          message: outcome.reason,
          error: outcome.ok ? undefined : 'ACTIVATION_FAILED',
          data: { endpoint: outcome.ok ? endpoint : undefined },
        };
      }

      if (action === 'disconnect') {
        const outcome = d.relayControl.deactivate({ surface, platformActorRef });
        return {
          success: outcome.ok,
          message: outcome.reason,
          error: outcome.ok ? undefined : 'DEACTIVATION_FAILED',
        };
      }

      return {
        success: false,
        message: `Unknown relay action "${String(args.action)}" (use connect, disconnect, or status).`,
        error: 'UNKNOWN_ACTION',
      };
    },
  };
}

export const defaultDistributedRelayCommandDescriptor = createDistributedRelayCommandDescriptor();
