import {
  type ApprovalCoordinator,
  type ApprovalCoordinatorGatewayPort,
  type ApprovalPresenterDismissal,
} from './ApprovalCoordinator.js';
import type { AgentPermissionService } from '../permissions/AgentPermissionService.js';
import type {
  SmartDecisionAdvice,
  SmartDecisionAdvisor,
  SmartDecisionInput,
} from './SmartDecisionAdvisor.js';
import { logger } from '../../../../logger.js';
import {
  SURFACE_DECISION_TYPES,
  surfaceChoiceToUnified,
  unifiedToSurfaceChoice,
} from './SurfaceDecisionContract.js';
import type {
  SurfaceDecisionChoice,
  SurfaceDecisionDismissal,
  SurfaceDecisionReceipt,
  SurfaceDecisionRequest,
  SurfaceDecisionScopeMemory,
  SurfaceDecisionType,
} from './SurfaceDecisionContract.js';
import type { ApprovalChoice, GrantScope } from '../../../../contracts/approval/UnifiedApprovalContract.js';
import {
  getUnifiedApprovalHarness,
  type UnifiedApprovalHarnessService,
} from './UnifiedApprovalHarnessService.js';
import type { DecisionService } from '../../../decisions/application/DecisionService.js';
import {
  createCaptureReplyIO,
  type SurfaceDecisionPendingFilter,
  type SurfaceDecisionPort,
} from './SurfaceDecisionPort.js';

export type SurfaceDecisionPendingEntry = {
  decisionType: SurfaceDecisionType;
  ref: string;
};

type SurfaceDecisionSpineOptions = {
  coordinator: Pick<ApprovalCoordinator, 'registerPendingApproval' | 'collectPresenterDismissals' | 'getGatewayPort'> &
    Partial<Pick<ApprovalCoordinator, 'listPendingMenuRefs'>>;
  scopeMemory: Pick<AgentPermissionService, 'respond' | 'evaluate'>;
  accessGate?: (input: { userId: string | null }) => Promise<{ allowed: boolean; reason?: string }>;
  /**
   * Opt-in pre-decision advisor (OFF when omitted). Never consulted by
   * resolve(): callers MAY invoke advisePending() before deciding.
   */
  smartAdvisor?: Pick<SmartDecisionAdvisor, 'advise'>;
  harness?: Pick<UnifiedApprovalHarnessService, 'recordDecisionReceipt' | 'concedeGrant' | 'evaluateAutoApproval'>;
  decisionService?: DecisionService;
};

export type SurfaceDecisionResolveInput =
  | (SurfaceDecisionRequest & {
      choice: SurfaceDecisionChoice;
      transportContext?: unknown;
    })
  | (SurfaceDecisionRequest & {
      rawArgs: string;
      transportContext?: unknown;
    });

const GROUPED_RECEIPT_PREFIX = '[grouped] ';

function persistReceiptIsolated(record: () => void, context: string): void {
  try {
    record();
  } catch (error) {
    logger.warn(
      `[SurfaceDecisionSpine] Failed to persist decision receipt (${context}): ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function resolveDecisionRiskLevel(decisionType: string): 'low' | 'medium' | 'high' | 'critical' {
  const normalized = decisionType.trim().toLowerCase();
  if (
    normalized.includes('value') ||
    normalized.includes('payment') ||
    normalized.includes('pix') ||
    normalized.includes('card') ||
    normalized.includes('selfmod') ||
    normalized.includes('full_access') ||
    normalized.includes('privileged')
  ) {
    return 'critical';
  }
  if (normalized.includes('mode') || normalized.includes('exec') || normalized.includes('shell')) {
    return 'high';
  }
  return 'medium';
}

/**
 * The single decision spine — every surface resolves any decision type through
 * resolve(), which composes access gating, duplicate coalescing, the typed
 * decision port, scope memory, and cross-surface presenter dismissals.
 */
export class SurfaceDecisionSpine {
  private readonly ports = new Map<SurfaceDecisionType, SurfaceDecisionPort>();
  private readonly coordinator: SurfaceDecisionSpineOptions['coordinator'];
  private readonly scopeMemory: SurfaceDecisionSpineOptions['scopeMemory'];
  private readonly accessGate: SurfaceDecisionSpineOptions['accessGate'];
  private readonly smartAdvisor: SurfaceDecisionSpineOptions['smartAdvisor'];
  private readonly harness?: Pick<UnifiedApprovalHarnessService, 'recordDecisionReceipt' | 'concedeGrant' | 'evaluateAutoApproval'>;
  private decisionService?: DecisionService;

  constructor(options: SurfaceDecisionSpineOptions) {
    this.coordinator = options.coordinator;
    this.scopeMemory = options.scopeMemory;
    this.accessGate = options.accessGate;
    this.smartAdvisor = options.smartAdvisor;
    this.harness = options.harness;
    this.decisionService = options.decisionService;
  }

  public attachDecisionService(decisionService: DecisionService): void {
    this.decisionService = decisionService;
  }

  public getDecisionService(): DecisionService | undefined {
    return this.decisionService;
  }

  public getGatewayPort(): ApprovalCoordinatorGatewayPort {
    return this.coordinator.getGatewayPort();
  }

  public registerDecisionPort(type: SurfaceDecisionType, port: SurfaceDecisionPort): void {
    this.ports.set(type, port);
  }

  public listRegisteredTypes(): SurfaceDecisionType[] {
    return SURFACE_DECISION_TYPES.filter((type) => this.ports.has(type));
  }

  /**
   * Explicit pre-decision advice hook. Callers MAY invoke this before
   * resolve(); the spine never consults it automatically, so wiring an
   * advisor can never change what resolve() does. Without an advisor the
   * answer is the fail-closed disabled verdict.
   */
  public async advisePending(input: SmartDecisionInput): Promise<SmartDecisionAdvice> {
    if (!this.smartAdvisor) {
      return { action: 'ask', source: 'disabled' };
    }
    return this.smartAdvisor.advise(input);
  }

  /**
   * First registered decision type whose port claims the reference, in the
   * canonical contract order. Cross-surface resolvers use this to honor
   * 'decisionType: first registered port claiming ref'; null means no port
   * claims it and callers fall back to their default type.
   */
  public findClaimingType(ref: string): SurfaceDecisionType | null {
    const normalized = String(ref || '').trim();
    for (const type of SURFACE_DECISION_TYPES) {
      const port = this.ports.get(type);
      if (port && port.findPending(normalized)) {
        return type;
      }
    }
    return null;
  }

  /**
   * Deterministic cross-surface pending listing: every registered port that
   * can enumerate its store contributes its refs under its own decision type,
   * then live coordinator menus contribute their rendered refs attributed to
   * the agent-run domain (the coordinator's gateway is the universal-run
   * approval store). Refs already listed by a port are not repeated.
   */
  public listPending(filter: SurfaceDecisionPendingFilter = {}): SurfaceDecisionPendingEntry[] {
    const entries: SurfaceDecisionPendingEntry[] = [];
    const seenKeys = new Set<string>();
    const portRefs = new Set<string>();
    for (const type of SURFACE_DECISION_TYPES) {
      const port = this.ports.get(type);
      if (!port?.listPending) {
        continue;
      }
      for (const ref of port.listPending(filter)) {
        const normalized = String(ref || '').trim();
        if (!normalized) {
          continue;
        }
        const key = `${type}:${normalized}`;
        if (seenKeys.has(key)) {
          continue;
        }
        seenKeys.add(key);
        portRefs.add(normalized);
        entries.push({ decisionType: type, ref: normalized });
      }
    }
    for (const ref of this.coordinator.listPendingMenuRefs?.() ?? []) {
      if (portRefs.has(ref)) {
        continue;
      }
      const key = `agent-run:${ref}`;
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);
      entries.push({ decisionType: 'agent-run', ref });
    }
    return entries;
  }

  public async resolve(input: SurfaceDecisionResolveInput): Promise<SurfaceDecisionReceipt> {
    if (this.accessGate) {
      const verdict = await this.accessGate({ userId: input.userId ?? null });
      if (!verdict.allowed) {
        return {
          resolved: false,
          receiptText: verdict.reason ?? null,
          decidedBy: 'operator',
          dismissals: [],
        };
      }
    }

    const ref = String(input.decisionRef || '').trim();
    const port = this.ports.get(input.decisionType);
    if (!port) {
      return { resolved: false, receiptText: null, decidedBy: 'operator', dismissals: [] };
    }

    const coalescing = this.coordinator.registerPendingApproval({
      sessionId: input.sessionId ?? '',
      ref,
      title: input.title ?? null,
      reason: input.reason ?? null,
      risk: input.risk ?? null,
    });
    const grouped =
      coalescing.isDuplicate && coalescing.leaderRef !== '' && coalescing.leaderRef !== ref;

    // TOCTOU guard: re-check pending state immediately before deciding.
    // A concurrent async request for the same ref could have resolved it
    // between registerPendingApproval and this point. Node.js single-threaded
    // event loop prevents true parallelism within a synchronous block, but
    // await boundaries yield the microtask queue. The engine's own idempotency
    // ensures a duplicate decision is harmless; this guard makes the short-path
    // explicit rather than relying on that alone.
    if (!port.findPending(ref)) {
      return { resolved: false, receiptText: null, decidedBy: 'operator', dismissals: [] };
    }

    const outcome =
      'rawArgs' in input && port.decideRaw
        ? await port.decideRaw({
            rawArgs: input.rawArgs,
            actorId: input.userId ?? null,
            chatId: input.chatId ?? null,
            transportContext: input.transportContext,
          })
        : await port.decide({
            ref,
            choice: readChoice(input),
            actorId: input.userId ?? null,
            surface: input.surface,
            chatId: input.chatId,
            sessionId: input.sessionId ?? null,
            io: createCaptureReplyIO(),
            transportContext: input.transportContext,
          });

    const receiptText =
      outcome.receiptText == null ? null : grouped ? `${GROUPED_RECEIPT_PREFIX}${outcome.receiptText}` : outcome.receiptText;

    if (outcome.resolved) {
      persistReceiptIsolated(() => {
        const unified = surfaceChoiceToUnified(readChoice(input));
        const harness = this.harness ?? getUnifiedApprovalHarness();
        const riskLevel = resolveDecisionRiskLevel(input.decisionType);
        harness.recordDecisionReceipt({
          approvalId: ref,
          actionName: `${input.decisionType}:${ref}`,
          choice: unified.choice,
          scope: unified.scope,
          resolvedBy: input.userId ?? input.surface ?? 'surface_decision_spine',
          reason: input.reason ?? input.title ?? undefined,
        });
        if (unified.choice === 'allow' && (unified.scope === 'session' || unified.scope === 'always') && riskLevel !== 'critical') {
          harness.concedeGrant({
            namespace: `${input.decisionType}:${ref}`,
            scope: unified.scope,
            sessionId: input.sessionId ?? undefined,
            grantedBy: input.userId ?? input.surface ?? 'surface_decision_spine',
            riskLevel,
          });
        }
      }, `${input.decisionType}:${ref}`);
    }

    return {
      resolved: outcome.resolved,
      receiptText,
      decidedBy: grouped ? 'coalesced-follower' : outcome.decidedBy,
      scopeMemory:
        outcome.resolved && 'choice' in input && input.choice !== 'once'
          ? this.recordScopeMemory(input, input.choice)
          : undefined,
      dismissals: outcome.resolved
        ? this.coordinator.collectPresenterDismissals([ref]).map(toReceiptDismissal)
        : [],
    };
  }

  public toUnifiedChoice(choice: SurfaceDecisionChoice): { readonly choice: ApprovalChoice; readonly scope: GrantScope } {
    return surfaceChoiceToUnified(choice);
  }

  public toSurfaceChoice(choice: ApprovalChoice, scope?: GrantScope): SurfaceDecisionChoice {
    return unifiedToSurfaceChoice(choice, scope);
  }

  /**
   * Best-effort scope memory write: a failing memory must never break the
   * operator's decision, so any error collapses into recorded:false. Raw-args
   * resolutions never reach this method — their engines run their own
   * permission memory inside the parsed decision itself.
   */
  private recordScopeMemory(
    input: SurfaceDecisionRequest,
    choice: SurfaceDecisionChoice,
  ): SurfaceDecisionScopeMemory {
    try {
      const remembered = this.scopeMemory.respond({
        choice,
        toolName: `${input.decisionType}:${input.decisionRef}`,
        pattern: input.title ?? input.reason ?? '',
        risk: input.risk ?? null,
        sessionId: input.sessionId ?? null,
        actorId: input.userId ?? null,
        surface: input.surface,
      });
      return {
        recorded: Boolean(remembered?.remembered),
        choice,
        expiresAt: remembered?.expiresAt ?? null,
      };
    } catch {
      return { recorded: false, choice, expiresAt: null };
    }
  }
}

function readChoice(input: SurfaceDecisionResolveInput): SurfaceDecisionChoice {
  return 'choice' in input ? input.choice : 'once';
}

function toReceiptDismissal(dismissal: ApprovalPresenterDismissal): SurfaceDecisionDismissal {
  return {
    surface: dismissal.platform,
    chatId: dismissal.chatId,
    resolvedRefs: [...dismissal.resolvedRefs],
    promptMessageId: dismissal.promptMessageId,
  };
}
