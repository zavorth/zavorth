import type { ZavorthExternalAgentGatewayService } from '../../../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { IsolationPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
import { mapProfileIsolationToPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
import type { IsolationHandle } from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import { parseIsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import type { IsolationPlaneManagerService } from './IsolationPlaneManagerService.js';
import type { IsolationPreparationOutcome } from '../../../domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import { logger } from '../../../logger.js';

export interface AgentIsolationPreparerRuntime {
  readonly manager: Pick<IsolationPlaneManagerService, 'prepare' | 'teardown'>;
  readonly listProfiles: Pick<ZavorthExternalAgentGatewayService, 'buildRegistrySnapshot'>;
  /**
   * Degradation policy for THIS deployment: null (default) means a missing
   * required isolation plane fails closed; a kind means agents may degrade
   * to that plane when their required one is unavailable.
   */
  readonly allowDegradationTo?: IsolationPlaneKind | null;
  /** Composition-level stall guard (P7.b): applied when the delegation hints none. */
  readonly idleTimeoutMs?: number;
}

interface LivePreparation {
  readonly handle: IsolationHandle;
  readonly kind: IsolationPlaneKind;
  readonly degradedFrom: IsolationPlaneKind | null;
}

/**
 * AgentIsolationPreparerService (Phase P1.d) — the P1.c wiring bridge.
 *
 * For every delegation target the preparer reads the agent's gateway
 * profile, maps its declared isolation onto the canonical plane kind and
 * mounts that isolation through the IsolationPlaneManagerService BEFORE
 * the load is dispatched; after the invocation the handle is torn down
 * with the manager's rigorous protocol. Agents without a canonical
 * isolation requirement dispatch directly — the preparer never invents a
 * requirement the profile did not declare.
 */
export class AgentIsolationPreparerService {
  private readonly manager: AgentIsolationPreparerRuntime['manager'];
  private readonly listProfiles: AgentIsolationPreparerRuntime['listProfiles'];
  private readonly allowDegradationTo: IsolationPlaneKind | null;
  private readonly idleTimeoutMs: number | null;
  private readonly live = new Map<string, LivePreparation>();

  constructor(runtime: AgentIsolationPreparerRuntime) {
    this.manager = runtime.manager;
    this.listProfiles = runtime.listProfiles;
    this.allowDegradationTo = runtime.allowDegradationTo ?? null;
    this.idleTimeoutMs = runtime.idleTimeoutMs ?? null;
  }

  public async prepareForAgent(
    agentId: string,
    hints?: { readonly idleTimeoutMs?: number },
  ): Promise<IsolationPreparationOutcome> {
    const id = String(agentId || '').trim();
    const existing = this.live.get(id);
    if (existing) {
      return {
        prepared: true,
        kind: existing.kind,
        degradedFrom: existing.degradedFrom,
        handleId: existing.handle.handleId,
        reason: `isolation already prepared for agent ${id}`,
      };
    }

    let profile: ZavorthExternalAgentProfileView | undefined;
    try {
      const snapshot = this.listProfiles.buildRegistrySnapshot();
      profile = snapshot.profiles.find((entry) => entry.id === id);
    } catch (error: unknown) {
      return {
        prepared: false,
        kind: null,
        degradedFrom: null,
        handleId: null,
        reason: `agent registry unavailable: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    if (!profile) {
      return {
        prepared: false,
        kind: null,
        degradedFrom: null,
        handleId: null,
        reason: `agent profile not found for isolation preparation: ${id}`,
      };
    }

    const requiredKind = mapProfileIsolationToPlaneKind(profile.isolation?.kind);
    if (!requiredKind) {
      return {
        prepared: true,
        kind: null,
        degradedFrom: null,
        handleId: null,
        reason: `agent ${id} declares no canonical isolation requirement; direct dispatch`,
      };
    }

    try {
      const idleTimeoutMs = hints?.idleTimeoutMs ?? this.idleTimeoutMs;
      const rawSpec = {
        requiredKind,
        ...(profile.root ? { workspaceRoot: profile.root } : {}),
        envAllowlist: [...(profile.envAllowlist ?? [])],
        networkMode: profile.allowRemoteNetwork === true ? 'open' : 'restricted',
        // Only a REAL number enters the spec — null (unwired policy) must not
        // leak into the strict schema.
        ...(typeof idleTimeoutMs === 'number' && Number.isFinite(idleTimeoutMs)
          ? { idleTimeoutMs }
          : {}),
      };
      const spec = parseIsolationMountSpec(rawSpec);
      if (!spec) {
        throw new Error(`isolation mount spec for agent ${id} failed the strict schema`);
      }
      const preparation = await this.manager.prepare(
        spec,
        this.allowDegradationTo ? { allowDegradationTo: this.allowDegradationTo } : undefined,
      );
      this.live.set(id, {
        handle: preparation.handle,
        kind: preparation.handle.kind,
        degradedFrom: preparation.degradedFrom,
      });
      return {
        prepared: true,
        kind: preparation.handle.kind,
        degradedFrom: preparation.degradedFrom,
        handleId: preparation.handle.handleId,
        reason: preparation.reason,
      };
    } catch (error: unknown) {
      return {
        prepared: false,
        kind: requiredKind,
        degradedFrom: null,
        handleId: null,
        reason: `isolation plane unavailable for agent ${id}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  public async releaseForAgent(agentId: string): Promise<{ released: boolean; reason: string }> {
    const id = String(agentId || '').trim();
    const entry = this.live.get(id);
    if (!entry) {
      return { released: false, reason: `no live isolation for agent ${id}` };
    }
    this.live.delete(id);
    try {
      await this.manager.teardown(entry.handle);
      return { released: true, reason: `isolation for agent ${id} released` };
    } catch (error: unknown) {
      logger.warn(`[AgentIsolationPreparerService] teardown failed for agent ${id}`, error);
      return {
        released: false,
        reason: `teardown failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /** Resolves the agent that owns a live isolation handle (event correlation). */
  public agentIdForHandle(handleId: string): string | null {
    for (const [agentId, entry] of this.live) {
      if (entry.handle.handleId === String(handleId || '').trim()) {
        return agentId;
      }
    }
    return null;
  }
}

/**
 * Structural view of the gateway profile fields the preparer consumes
 * (keeps this adapter decoupled from the full profile contract).
 */
interface ZavorthExternalAgentProfileView {
  readonly id: string;
  readonly isolation?: { readonly kind?: unknown } | null;
  readonly root?: string | null;
  readonly envAllowlist?: readonly string[];
  readonly allowRemoteNetwork?: boolean;
}
