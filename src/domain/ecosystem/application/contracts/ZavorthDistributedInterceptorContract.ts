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

import { CONTRACTS } from '../../../../contracts/registry.js';
import type {
  MiddlewareContext,
  MiddlewareEvent,
  MiddlewareResult,
  MiddlewareStage,
} from './ZavorthMiddlewareChainContract.js';

export const ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DISTRIBUTED_INTERCEPTOR;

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
  /** Unique identifier of this interception (shared by envelope and receipt). */
  readonly dispatchId: string;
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
  /** Governance audit sink: called once per dispatch with the structured receipt. */
  readonly receiptSink?: RemoteRelayDecisionReceiptSink;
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

/**
 * Structured audit record for one remote relay dispatch. Emitted per
 * interception (allow, deny, or failure-policy fallback); decisionHash is the
 * SHA-256 of the raw remote response (attestation of what the fleet node
 * answered), and dispatchId links the sent envelope to this receipt.
 */
export type RemoteRelayDecisionReceipt = {
  readonly dispatchId: string;
  readonly stage: MiddlewareStage;
  readonly decisionSource: 'remote' | 'failure';
  readonly decision: 'allow' | 'deny' | 'continue';
  readonly reason: string;
  readonly latencyMs: number;
  readonly decisionHash: string;
  readonly dispatchedAt: string;
  readonly failureCause?: RemoteRelayFailureCause;
};

/** Receives the per-dispatch audit record; must never break the chain. */
export type RemoteRelayDecisionReceiptSink = (receipt: RemoteRelayDecisionReceipt) => void;

/**
 * Parses the fleet allowlist from a comma/semicolon/newline separated env
 * string. Entries: exact hostnames ("relay.company.com"), wildcard subdomain
 * patterns ("*.company.com" matches the apex and any subdomain), and optional
 * port pins ("relay.company.com:443").
 */
export function parseRelayAllowedHosts(raw: string | undefined | null): readonly string[] {
  if (!raw) return [];
  return raw
    .split(/[;,\n\s]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * True when no allowlist is configured (back-compat open default) or the
 * endpoint's hostname (+ optional port) matches a rule. Fails closed on
 * unparseable URLs.
 */
export function isRelayEndpointAllowed(endpointUrl: string, allowedHosts: readonly string[]): boolean {
  if (allowedHosts.length === 0) return true;
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
  return allowedHosts.some((rule) => matchRelayHostRule(hostname, port, rule));
}

function matchRelayHostRule(hostname: string, port: number, rule: string): boolean {
  const separatorIndex = rule.lastIndexOf(':');
  const hasPort = separatorIndex > 0 && /^\d+$/.test(rule.slice(separatorIndex + 1));
  const ruleHost = (hasPort ? rule.slice(0, separatorIndex) : rule).toLowerCase();
  const rulePort = hasPort ? Number(rule.slice(separatorIndex + 1)) : null;
  if (rulePort !== null && port !== rulePort) return false;
  if (ruleHost.startsWith('*.')) {
    const suffix = ruleHost.slice(2);
    return hostname === suffix || hostname.endsWith(`.${suffix}`);
  }
  return hostname === ruleHost;
}
