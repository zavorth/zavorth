/**
 * Distributed interceptor governance — contract for fleet-wide relay of
 * middleware chain events.
 *
 * Product stance (v1.0 public): the relay ships out of the box. With no
 * remote endpoint activated the chain stays 100% in-process (zero weight,
 * zero latency). When an operator activates an endpoint, security events are
 * serialized to a remote policy node that answers allow/deny within the
 * chain's remaining budget.
 *
 * Failure semantics: `pre_tool_call` fails CLOSED (a unavailable fleet policy
 * blocks execution); cosmetic/advisory stages fail SOFT (the local chain
 * proceeds). Loopback HTTP is allowed for local deployments and hermetic
 * tests; any non-loopback endpoint MUST use TLS (https).
 */

import type {
  MiddlewareContext,
  MiddlewareEvent,
  MiddlewareResult,
  MiddlewareStage,
} from './ZavorthMiddlewareChainContract.js';

export const ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION =
  'zavorth-distributed-interceptor/1' as const;

export type RemoteRelayFailureCause =
  | 'budget-exhausted'
  | 'timeout'
  | 'network'
  | 'http-status'
  | 'malformed-response';

export type RemoteRelayFailurePolicy = 'fail-closed' | 'fail-soft';

/**
 * Default failure policy per stage: execution gating fails closed (an
 * unreachable fleet policy must not silently widen permissions), advisory
 * and rendering stages fail soft.
 */
export const DEFAULT_REMOTE_RELAY_FAILURE_POLICY: Readonly<
  Record<MiddlewareStage, RemoteRelayFailurePolicy>
> = {
  pre_tool_call: 'fail-closed',
  context_assembly: 'fail-soft',
  post_inference: 'fail-soft',
  render: 'fail-soft',
};

export type RemoteRelayDecision =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny'; readonly reason: string };

export type RemoteRelayDispatchEnvelope = {
  readonly contractVersion: typeof ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION;
  readonly stage: MiddlewareStage;
  readonly payload: unknown;
  readonly sessionId: string;
  readonly userId: string;
  readonly deadlineMs: number;
  readonly dispatchedAt: string;
};

export type RemoteRelayConfig = {
  /** Remote policy node endpoint. https:// required off-loopback. */
  readonly endpointUrl: string;
  /** Optional bearer token sent as `Authorization: Bearer <token>`. */
  readonly bearerToken?: string;
  /** Per-stage failure policy overrides on top of the defaults. */
  readonly failurePolicy?: Partial<Record<MiddlewareStage, RemoteRelayFailurePolicy>>;
  /** Hard cap per request even when the chain budget is larger. */
  readonly maxRequestMs?: number;
};

/** Raised when a relay configuration is invalid (bad URL, insecure off-loopback). */
export class RemoteRelayConfigError extends Error {
  public readonly endpointUrl: string;

  constructor(endpointUrl: string, reason: string) {
    super(`Invalid remote relay endpoint "${endpointUrl}": ${reason}`);
    this.name = 'RemoteRelayConfigError';
    this.endpointUrl = endpointUrl;
  }
}

/** Raised when the transport to the remote policy node fails in any way. */
export class RemoteRelayTransportError extends Error {
  public readonly cause: RemoteRelayFailureCause;

  constructor(cause: RemoteRelayFailureCause, detail: string) {
    super(`Remote relay transport failure (${cause}): ${detail}`);
    this.name = 'RemoteRelayTransportError';
    this.cause = cause;
  }
}

/**
 * The distributed interceptor port: dispatch one chain event to the remote
 * policy node and resolve its decision as a chain result. The local adapter
 * contract: implementations MUST honor the chain's remaining budget and MUST
 * map transport failures through the stage's failure policy.
 */
export interface DistributedInterceptorPort {
  dispatch(input: {
    event: MiddlewareEvent<unknown>;
    ctx: MiddlewareContext;
  }): Promise<MiddlewareResult>;
}

export function resolveRemoteRelayFailurePolicy(
  config: RemoteRelayConfig,
  stage: MiddlewareStage,
): RemoteRelayFailurePolicy {
  return config.failurePolicy?.[stage] ?? DEFAULT_REMOTE_RELAY_FAILURE_POLICY[stage];
}

export function isRemoteRelayDecision(value: unknown): value is RemoteRelayDecision {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.kind === 'allow') return true;
  if (record.kind === 'deny') return typeof record.reason === 'string' && record.reason.trim().length > 0;
  return false;
}
