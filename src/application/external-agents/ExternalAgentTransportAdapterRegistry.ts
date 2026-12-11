/**
 * ExternalAgentTransportAdapterRegistry (Phase P1.a) — pluggable registry
 * of external-agent transport adapters.
 *
 * Transports stop being hardwired — every component that knows how to talk
 * to an external agent over a TransportKind (acp, mcp, http, cli) can
 * register itself here once, and every consumer resolves through the
 * registry instead of importing concrete adapters. Duplicate registration
 * for the same kind is fail-closed; listing is deterministic (richest
 * transport first, mirroring the canonical chain ordering).
 */
import { compareTransportKinds } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import type { TransportKind } from '../../domain/ecosystem/domain/external-agents/TransportKind.js';

export interface ExternalAgentTransportAdapter {
  readonly kind: TransportKind;
  readonly label: string;
  /** Cheap synchronous availability probe (declared capability). */
  isAvailable(): boolean;
}

export class ExternalAgentTransportAdapterRegistry {
  private readonly adapters = new Map<TransportKind, ExternalAgentTransportAdapter>();

  /** Registers an adapter; a duplicate kind is rejected fail-closed. */
  public register(adapter: ExternalAgentTransportAdapter): void {
    if (this.adapters.has(adapter.kind)) {
      throw new Error(
        `[ExternalAgentTransportAdapterRegistry] transport '${adapter.kind}' is already registered; unregister it first.`,
      );
    }
    this.adapters.set(adapter.kind, adapter);
  }

  public unregister(kind: TransportKind): boolean {
    return this.adapters.delete(kind);
  }

  public resolve(kind: TransportKind): ExternalAgentTransportAdapter | null {
    return this.adapters.get(kind) ?? null;
  }

  /** Deterministic listing: richest transport first. */
  public listKinds(): TransportKind[] {
    return [...this.adapters.keys()].sort(compareTransportKinds);
  }

  public get size(): number {
    return this.adapters.size;
  }
}
