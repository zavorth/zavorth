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
import { type SessionModeStore } from './SessionModeStore.js';
import { ModeSwitchService, type ModeApprovalSubmitter, type ModePolicyProvider } from './ModeSwitchService.js';
import { type ModeRepository, type RepositoryLoadReport } from './ModeRepository.js';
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
export declare function createModeRuntime(options: ModeRuntimeOptions): ModeRuntime;
//# sourceMappingURL=ModeRuntime.d.ts.map