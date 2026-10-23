/**
 * ModeRuntime — the composition root of the mode system.
 *
 * The host (harness bootstrap) calls createModeRuntime() once and receives
 * every collaborator wired together: registry (persisted custom modes,
 * catalog events on the bus), switch service (approval-aware, turn-boundary
 * commits), resolver, composer, and the surface-adapter factory. Surfaces
 * never wire pieces themselves — one runtime, one truth (§5.3).
 */
import { ModeRegistry } from './ModeRegistry.js';
import { ModeResolver } from './ModeResolver.js';
import { ModePolicyComposer } from './ModePolicyComposer.js';
import { ModeEventBus } from './ModeEventBus.js';
import { InMemorySessionModeStore, type SessionModeStore } from './SessionModeStore.js';
import { ModeSwitchService, type ModeApprovalSubmitter, type ModePolicyProvider } from './ModeSwitchService.js';
import {
  loadRepositoryIntoRegistry,
  type ModeRepository,
  type RepositoryLoadReport,
} from './ModeRepository.js';
import { CORE_BUILD_SPEC } from './native/core-build.js';
import { CORE_ORCHESTRATOR_SPEC } from './native/core-orchestrator.js';
import { CORE_PLAN_SPEC } from './native/core-plan.js';

export interface ModeRuntime {
  readonly registry: ModeRegistry;
  readonly bus: ModeEventBus;
  readonly store: SessionModeStore;
  readonly resolver: ModeResolver;
  readonly composer: ModePolicyComposer;
  readonly switchService: ModeSwitchService;
  /** Loads persisted custom modes. Call once during boot, before serving. */
  boot(): Promise<RepositoryLoadReport>;
}

export interface ModeRuntimeOptions {
  /** Per-session policy inputs (authority, workspace, sandbox, approval). */
  readonly policies: ModePolicyProvider;
  /** Custom-mode persistence; when absent, the catalog is code-only. */
  readonly repository?: ModeRepository;
  readonly bus?: ModeEventBus;
  readonly store?: SessionModeStore;
  /** Central approval binding; without it, approvals stay in-domain. */
  readonly approvalSubmitter?: ModeApprovalSubmitter;
}

export function createModeRuntime(options: ModeRuntimeOptions): ModeRuntime {
  const bus = options.bus ?? new ModeEventBus();

  // Catalog events bridge onto the same bus every surface listens to.
  // SessionId '' marks a broadcast catalog event (no session owns it).
  const registry = new ModeRegistry({
    onCreated: (spec) => bus.publish('mode.created', '', { modeId: spec.id, version: spec.version }),
    onUpdated: (previous, next) =>
      bus.publish('mode.updated', '', { modeId: next.id, version: next.version }),
    onStatusChanged: (spec, from, to) => {
      if (to === 'disabled') bus.publish('mode.disabled', '', { modeId: spec.id });
      if (to === 'archived') bus.publish('mode.archived', '', { modeId: spec.id });
    },
  });

  // Native modes ship with the runtime; customs extend them.
  registry.register(CORE_BUILD_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_ORCHESTRATOR_SPEC, { allowCoreRegistration: true });
  registry.register(CORE_PLAN_SPEC, { allowCoreRegistration: true });

  const resolver = new ModeResolver(registry);
  const composer = new ModePolicyComposer();
  const store = options.store ?? new InMemorySessionModeStore();
  const switchService = new ModeSwitchService({
    resolver,
    composer,
    bus,
    store,
    policies: options.policies,
    approvalSubmitter: options.approvalSubmitter,
  });

  const repository = options.repository;
  return {
    registry,
    bus,
    store,
    resolver,
    composer,
    switchService,
    async boot(): Promise<RepositoryLoadReport> {
      // Last-known-good (§12.7): if persistence fails, the natives stay
      // registered and the runtime keeps serving — no boot crash.
      if (!repository) return { loaded: 0, disabled: [], failed: [] };
      try {
        return await loadRepositoryIntoRegistry(repository, registry);
      } catch (error) {
        // REGISTRY_UNAVAILABLE: the catalog continues with natives only.
        console.error('[ModeRuntime] persisted mode load failed:', error);
        return { loaded: 0, disabled: [], failed: [String(error)] };
      }
    },
  };
}
