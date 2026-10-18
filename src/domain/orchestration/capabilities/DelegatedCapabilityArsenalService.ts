import type {
  CapabilitySearchOptions,
  DeclarativeCapabilityManifest,
  ICapabilitySearchPort,
  ScoredCapabilityMatch,
} from '../../ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { LocalDeterministicSearchAdapter } from '../../ecosystem/infrastructure/retrieval/LocalDeterministicSearchAdapter.js';
import {
  isDelegatedCapabilityManifest,
  parseAgentIdFromProvenance,
  toSearchManifest,
  type DelegatedCapabilityManifest,
} from './DelegatedCapabilityManifest.js';

export interface DelegatedCapabilityMatch {
  readonly match: ScoredCapabilityMatch;
  readonly manifest: DelegatedCapabilityManifest;
}

export interface DelegatedCapabilityArsenalRuntime {
  /** Retrieval port; defaults to the house offline-first deterministic adapter. */
  readonly port?: ICapabilitySearchPort;
}

/**
 * DelegatedCapabilityArsenalService (Phase P1.c) — the live mirror.
 *
 * Holds the arsenal catalog of externally delegated capability manifests and
 * wires it into the canonical ICapabilitySearchPort: the Supervisor and the
 * task planner search the SAME hybrid index they already use, and every hit
 * is joined back with the live arsenal entry. The mirror is alive by
 * construction: evicted (disconnected) agents keep their stale index entries
 * but never surface again — a capability only counts while its agent lives
 * in the catalog.
 */
export class DelegatedCapabilityArsenalService {
  private readonly port: ICapabilitySearchPort;
  private readonly catalog = new Map<string, DelegatedCapabilityManifest>();

  constructor(runtime: DelegatedCapabilityArsenalRuntime = {}) {
    this.port = runtime.port ?? new LocalDeterministicSearchAdapter();
  }

  /**
   * Publishes manifests into the arsenal mirror and the retrieval index.
   * Structurally invalid manifests are rejected fail-closed. The port's
   * batch semantics index the WHOLE live catalog, so republishing on
   * reconnect refreshes every live capability and prunes vanished ones.
   */
  public async publish(manifests: readonly DelegatedCapabilityManifest[]): Promise<number> {
    let accepted = 0;
    for (const manifest of manifests) {
      if (!isDelegatedCapabilityManifest(manifest)) {
        continue;
      }
      this.catalog.set(manifest.capabilityId, manifest);
      accepted += 1;
    }
    if (this.catalog.size > 0) {
      const projection: DeclarativeCapabilityManifest[] = [...this.catalog.values()].map(toSearchManifest);
      await this.port.indexCapabilities(projection);
    }
    return accepted;
  }

  /** Hybrid search through the port, joined with the live arsenal catalog. */
  public async search(
    query: string,
    options?: CapabilitySearchOptions,
  ): Promise<readonly DelegatedCapabilityMatch[]> {
    const matches = await this.port.search(query, options);
    const live: DelegatedCapabilityMatch[] = [];
    for (const match of matches) {
      const manifest = this.catalog.get(match.capabilityId);
      if (!manifest) {
        // Evicted/disconnected agent: out of the live mirror, out of the answer.
        continue;
      }
      live.push({ match, manifest });
    }
    return live;
  }

  /** Removes every capability of an agent from the live mirror. */
  public evict(agentId: string): number {
    let removed = 0;
    for (const [capabilityId, manifest] of this.catalog) {
      if (parseAgentIdFromProvenance(manifest.provenance) === String(agentId || '').trim()) {
        this.catalog.delete(capabilityId);
        removed += 1;
      }
    }
    return removed;
  }

  /** Exact-id resolution used by the delegating tool before any execution. */
  public resolve(capabilityId: string): DelegatedCapabilityManifest | null {
    return this.catalog.get(String(capabilityId || '').trim()) ?? null;
  }

  public list(): readonly DelegatedCapabilityManifest[] {
    return [...this.catalog.values()];
  }
}
