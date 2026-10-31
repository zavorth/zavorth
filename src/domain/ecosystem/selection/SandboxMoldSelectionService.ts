import {
  filterByConstraints,
  type ConstrainedCandidate,
} from './ConstraintFilter.js';
import type { SelectionTrustLevel } from './DeclarativeCapabilityMetadata.js';
import {
  BUILTIN_SANDBOX_MOLDS,
  findSandboxMold,
  type SandboxMold,
  type SandboxMoldLanguage,
} from './SandboxMoldCatalog.js';
import {
  consumeOperation,
  isGrantActive,
  type GovernedGrant,
} from '../../governance/grants/GrantKernel.js';
import { logger } from '../../../logger.js';
import type { IContainerRuntimeManager, EngineStatus } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

/**
 * SandboxMoldSelectionService (P8/S8 — LLM-decide-o-sandbox).
 *
 * The single selection path for EVERY caller (the main agent's tool calls and
 * subagent executions ride the same request):
 *
 *   catálogo de moldes  -> listMolds(): the declarative catalog with live
 *                          availability and honest hints — the LLM reads and
 *                          CHOOSES
 *   a LLM escolhe       -> select(moldId): the choice is a CANDIDATE, never
 *                          an order —
 *   portões validam     -> ConstraintFilter (SelectionPlane) eliminates
 *                          molds that do not satisfy the run requirements,
 *                          with one-sentence audit reasons; GrantKernel
 *                          gates grant-required molds (active grant,
 *                          operation budget, spend ceiling, expiry)
 *   preparador monta    -> the availability probe assembles the prepared
 *                          sandbox: ready, or the precise gap with the
 *                          governed fix (S7 provisioning through system_config)
 */

export interface SandboxMoldAvailability {
  readonly moldId: string;
  readonly available: boolean;
  readonly detail: string;
  /** The governed fix when the gap is a missing container box (S7). */
  readonly governedFix?: string;
}

/** One catalog entry for the LLM: the mold + its live availability. */
export interface SandboxMoldListing extends SandboxMoldAvailability {
  readonly label: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly requiredTrustLevel: SelectionTrustLevel;
  readonly languages: readonly SandboxMoldLanguage[];
  readonly isolationKind: SandboxMold['hints']['isolationKind'];
  readonly network: SandboxMold['hints']['network'];
  readonly grantRequired: boolean;
  readonly llmHint: string;
}

export interface PreparedSandbox {
  readonly moldId: string;
  readonly label: string;
  readonly language: SandboxMoldLanguage;
  readonly isolationKind: SandboxMold['hints']['isolationKind'];
  readonly securityLevel: SandboxMold['hints']['securityLevel'];
  readonly ready: boolean;
  readonly detail: string;
  readonly governedFix?: string;
  readonly grantConsumed: boolean;
  readonly selectedAt: string;
}

export interface SandboxSelectionRequest {
  readonly moldId: string;
  readonly language: SandboxMoldLanguage;
  /** The session's trust level (gates the mold's requiredTrustLevel). */
  readonly sessionTrustLevel: SelectionTrustLevel;
  /** When true, only network-capable molds survive the constraint gate. */
  readonly needsNetwork?: boolean;
  /** The active grant covering grant-required molds (GrantKernel gate). */
  readonly grant?: GovernedGrant | null;
}

export interface SandboxMoldSelectionPorts {
  /** Live availability per mold (the preparer's probe). */
  isAvailable(mold: SandboxMold): SandboxMoldAvailability;
  now(): Date;
}

export interface SandboxMoldSelectionOptions {
  readonly ports?: Partial<SandboxMoldSelectionPorts>;
  readonly catalog?: readonly SandboxMold[];
  readonly crm?: IContainerRuntimeManager | null;
}

const GOVERNED_PROVISIONING_FIX =
  'propose sandbox provisioning through system_config (subsystem "sandbox", operation "provision") '
  + '— the box is pulled, probed and receipted at runtime with your approval';

export class SandboxMoldSelectionService {
  private readonly catalog: readonly SandboxMold[];
  private readonly ports: SandboxMoldSelectionPorts;
  private readonly crm: IContainerRuntimeManager | null;

  constructor(options: SandboxMoldSelectionOptions = {}) {
    this.catalog = options.catalog ?? BUILTIN_SANDBOX_MOLDS;
    this.crm = options.crm ?? null;
    this.ports = {
      isAvailable: options.ports?.isAvailable ?? ((mold) => defaultAvailabilityProbe(mold, this.crm)),
      now: options.ports?.now ?? (() => new Date()),
    };
  }

  /** Catálogo + disponibilidade viva + hints honestos — o que a LLM lê. */
  public listMolds(): readonly SandboxMoldListing[] {
    return this.catalog.map((mold) => {
      const availability = this.ports.isAvailable(mold);
      return {
        moldId: availability.moldId,
        available: availability.available,
        detail: availability.detail,
        ...(availability.governedFix ? { governedFix: availability.governedFix } : {}),
        label: mold.metadata.label ?? mold.metadata.capabilityId,
        description: mold.metadata.description ?? '',
        tags: mold.metadata.tags,
        requiredTrustLevel: mold.metadata.requiredTrustLevel,
        languages: mold.hints.languages,
        isolationKind: mold.hints.isolationKind,
        network: mold.hints.network,
        grantRequired: mold.hints.grantRequired,
        llmHint: mold.hints.llmHint,
      };
    });
  }

  /**
   * The LLM's choice, validated by the gates. Fail-closed at every step with
   * a precise reason — a choice is a candidate, never an order.
   */
  public select(request: SandboxSelectionRequest): PreparedSandbox {
    const mold = findSandboxMold(request.moldId, this.catalog);
    if (!mold) {
      throw new Error(
        `Unknown sandbox mold "${request.moldId}". Call sandbox_select action=list for the catalog.`,
      );
    }
    if (!mold.hints.languages.includes(request.language)) {
      throw new Error(
        `Sandbox mold "${mold.metadata.capabilityId}" does not run ${request.language} `
        + `(honest capabilities: ${mold.hints.languages.join(', ')}).`,
      );
    }

    // Gate 1 — SelectionPlane ConstraintFilter: the run requirements must be
    // satisfied by DECLARED metadata; absence is never permission.
    const requiredTags = [`lang-${request.language}`];
    const filter = filterByConstraints(
      this.catalog.map((candidate) => ({
        mold: candidate,
        capabilityId: candidate.metadata.capabilityId,
        metadata: candidate.metadata,
      })),
      {
        trustLevel: request.sessionTrustLevel,
        requiredTags,
      },
    );
    const survived = filter.survivors.some((entry) => entry.capabilityId === mold.metadata.capabilityId);
    if (!survived) {
      const elimination = filter.eliminated.find((entry) => entry.capabilityId === mold.metadata.capabilityId);
      const reason = elimination?.reason
        ?? `mold "${mold.metadata.capabilityId}" does not satisfy the run requirements`;
      throw new Error(`Sandbox selection blocked by the constraint gate: ${reason}`);
    }

    // Gate 2 — GrantKernel: grant-required molds consume a governed operation.
    // The grant must be ACTIVE before the consumption; consumeOperation throws
    // fail-closed on anything else. Exhaustion BY this operation is
    // legitimate — the operation was covered.
    let grantConsumed = false;
    if (mold.hints.grantRequired) {
      const grant = request.grant ?? null;
      if (!grant || !isGrantActive(grant, this.ports.now())) {
        throw new Error(
          `Sandbox mold "${mold.metadata.capabilityId}" requires an active governed grant (GrantKernel): `
          + 'approve one through the trust/harness path before executing in this tier.',
        );
      }
      consumeOperation(grant, { now: this.ports.now() });
      grantConsumed = true;
    }

    // Preparador — the live availability probe assembles the prepared sandbox.
    const availability = this.ports.isAvailable(mold);
    const prepared: PreparedSandbox = {
      moldId: mold.metadata.capabilityId,
      label: mold.metadata.label ?? mold.metadata.capabilityId,
      language: request.language,
      isolationKind: mold.hints.isolationKind,
      securityLevel: mold.hints.securityLevel,
      ready: availability.available,
      detail: availability.detail,
      ...(availability.governedFix ? { governedFix: availability.governedFix } : {}),
      grantConsumed,
      selectedAt: this.ports.now().toISOString(),
    };

    logger.info('[SandboxMoldSelection] mold selected through the gates', {
      moldId: prepared.moldId,
      language: prepared.language,
      ready: prepared.ready,
      grantConsumed,
    });
    return prepared;
  }
}

/** Default availability probe: local runtimes are ready; container tiers consult the CRM engine status. */
function defaultAvailabilityProbe(mold: SandboxMold, crm?: IContainerRuntimeManager | null): SandboxMoldAvailability {
  if (mold.metadata.capabilityId === 'sandbox.docker' || mold.metadata.capabilityId === 'sandbox.gvisor') {
    if (!crm) {
      return {
        moldId: mold.metadata.capabilityId,
        available: false,
        detail: 'CRM not available for engine status check.',
        governedFix: 'Register Docker engine via system_config.',
      };
    }
    const engines = crm.listEnginesSync ? crm.listEnginesSync() : [];
    const dockerEngine = engines.find((e) => e.name === 'docker');
    if (!dockerEngine) {
      return {
        moldId: mold.metadata.capabilityId,
        available: false,
        detail: 'Docker engine not registered in CRM.',
        governedFix: 'Governed provisioning via system_config can install/start the required engine.',
      };
    }
    if (!dockerEngine.available) {
      return {
        moldId: mold.metadata.capabilityId,
        available: false,
        detail: 'Docker engine not available via CRM.',
        governedFix: 'Governed provisioning via system_config can install/start the required engine.',
      };
    }
    const gvisorMissing = mold.metadata.capabilityId === 'sandbox.gvisor' && dockerEngine.sandboxRuntime !== 'runsc';
    if (gvisorMissing) {
      return {
        moldId: mold.metadata.capabilityId,
        available: false,
        detail: 'gVisor (runsc) is not active on this host',
        governedFix: 'Configure ZAVORTH_DOCKER_SANDBOX_RUNTIME=runsc.',
      };
    }
    return { moldId: mold.metadata.capabilityId, available: true, detail: 'Docker engine available via CRM.' };
  }
  if (mold.metadata.capabilityId === 'sandbox.firecracker') {
    if (!crm) {
      return {
        moldId: mold.metadata.capabilityId,
        available: false,
        detail: 'CRM not available for engine status check.',
        governedFix: 'Register Firecracker engine via system_config.',
      };
    }
    const engines = crm.listEnginesSync ? crm.listEnginesSync() : [];
    const firecrackerEngine = engines.find((e) => e.name === 'firecracker');
    if (firecrackerEngine?.available) {
      return { moldId: mold.metadata.capabilityId, available: true, detail: 'Firecracker engine available via CRM.' };
    }
    return { moldId: mold.metadata.capabilityId, available: false, detail: 'Firecracker engine not available via CRM.' };
  }
  // wasm and local-jail are local runtimes — always assemblable.
  return { moldId: mold.metadata.capabilityId, available: true, detail: 'local runtime ready' };
}

let singletonSelectionService: SandboxMoldSelectionService | null = null;

/**
 * Process-wide selection service (P8/S8): the SAME path for the main agent
 * and for subagent executions — any caller resolving a sandbox goes through
 * the same catalog, gates and preparer.
 */
export function getSandboxMoldSelectionService(): SandboxMoldSelectionService {
  if (!singletonSelectionService) {
    singletonSelectionService = new SandboxMoldSelectionService();
  }
  return singletonSelectionService;
}

/** Test seam. */
export function resetSandboxMoldSelectionService(): void {
  singletonSelectionService = null;
}
