/**
 * Fabric routing activation — the opt-in switch for intelligent routing.
 *
 * Intelligent routing (breaker-aware failover proposals across the adapter
 * Fabric) is disabled by default on purpose: it changes where requests
 * execute, and that is always a user decision. It is enabled through the
 * configure_llm_profile tool (actions routing_status / routing_enable /
 * routing_disable) or by setting ZAVORTH_FABRIC_ROUTING=enabled.
 *
 * Even when enabled, failover stays advisory: the resolver proposes and
 * emits telemetry, and the official routing engine makes the execution
 * decision.
 */

export const FABRIC_ROUTING_ENV_KEY = 'ZAVORTH_FABRIC_ROUTING';

const ENABLED_VALUES: readonly string[] = ['enabled', 'on', 'true', '1', 'yes'];

export type FabricRoutingActivationEnv = Record<string, string | undefined>;

export function parseFabricRoutingFlag(raw: string | undefined): boolean {
  if (!raw) {
    return false;
  }
  return ENABLED_VALUES.includes(raw.trim().toLowerCase());
}

export function isFabricRoutingEnabled(env: FabricRoutingActivationEnv = process.env): boolean {
  return parseFabricRoutingFlag(env[FABRIC_ROUTING_ENV_KEY]);
}

export function fabricRoutingEnvValue(enabled: boolean): 'enabled' | 'disabled' {
  return enabled ? 'enabled' : 'disabled';
}

export interface FabricRoutingDescriptor {
  key: string;
  enabled: boolean;
  defaultState: 'disabled';
  activation: {
    tool: 'configure_llm_profile';
    actions: ['routing_status', 'routing_enable', 'routing_disable'];
    envValue: 'enabled';
  };
  notes: string[];
}

export function describeFabricRouting(
  env: FabricRoutingActivationEnv = process.env,
): FabricRoutingDescriptor {
  return {
    key: FABRIC_ROUTING_ENV_KEY,
    enabled: isFabricRoutingEnabled(env),
    defaultState: 'disabled',
    activation: {
      tool: 'configure_llm_profile',
      actions: ['routing_status', 'routing_enable', 'routing_disable'],
      envValue: 'enabled',
    },
    notes: [
      'Disabled by default: routing changes where requests execute, so enabling it is always a user decision.',
      'Failover proposals are advisory; the official routing engine decides execution.',
      'Circuit transitions and failover proposals publish auditable Fabric resilience telemetry.',
    ],
  };
}
