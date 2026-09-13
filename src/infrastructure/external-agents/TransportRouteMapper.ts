/**
 * Common transport protocol/route mapper (Phase 7 of the runtime unification
 * plan). Maps external-agent transports onto the canonical route vocabulary so
 * receipts, degradation notices and diagnostics use one identifier scheme
 * (`external-agent:<agentId>:<kind>`) regardless of transport. Pure functions
 * — no I/O. Raw secrets never enter a descriptor: values are sanitized.
 */

import type { TransportKind } from '../../domain/external-agents/TransportKind.js';
import { redactSensitiveText } from '../../security/SensitiveDataGuard.js';

/**
 * Wire protocol an external agent speaks over its transport. `pty` is
 * reserved for the planned PTY border adapter; existing transports keep their
 * own kind as protocol.
 */
export type ExternalTransportProtocol = 'acp' | 'mcp' | 'http' | 'cli' | 'pty';

const TRANSPORT_PROTOCOLS: Readonly<Record<TransportKind, ExternalTransportProtocol>> = {
  acp: 'acp',
  mcp: 'mcp',
  http: 'http',
  cli: 'cli',
  pty: 'pty',
};

export function transportKindToProtocol(kind: TransportKind): ExternalTransportProtocol {
  return TRANSPORT_PROTOCOLS[kind];
}

export type TransportRouteDescriptor = {
  /** Canonical route id: `external-agent:<agentId>:<kind>`. */
  routeId: string;
  protocol: ExternalTransportProtocol;
  transportKind: TransportKind;
  /** How the transport is reached: a spawned command or a network endpoint. */
  reach: 'command' | 'endpoint';
  /** Sanitized command or endpoint value (never credentials). */
  descriptor: string;
};

export function describeTransportRoute(input: {
  agentId: string;
  kind: TransportKind;
  command?: string | null;
  endpoint?: string | null;
}): TransportRouteDescriptor {
  const agentId = String(input.agentId || 'unknown').trim().toLowerCase() || 'unknown';
  const command = String(input.command || '').trim();
  const endpoint = String(input.endpoint || '').trim();
  const reach: TransportRouteDescriptor['reach'] = input.kind === 'http' || input.kind === 'mcp'
    ? 'endpoint'
    : 'command';
  const rawDescriptor = reach === 'endpoint' ? endpoint : command;
  return {
    routeId: `external-agent:${agentId}:${input.kind}`,
    protocol: transportKindToProtocol(input.kind),
    transportKind: input.kind,
    reach,
    descriptor: redactSensitiveText(rawDescriptor || 'unspecified'),
  };
}
