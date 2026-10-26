/**
 * ModeCommandAdapter — what the /mode command is in this system
 * (PLAN §14.5).
 *
 * The command keeps working through deterministic aliasing — never through a
 * second source of truth:
 *   /mode                     → the shared ModeState + current authority
 *   /mode core/plan           → a real ModeCommand through ModeSwitchService
 *   /mode BUILD (tier alias)  → a user-authority ceiling change: lowering
 *                               applies immediately (§10.3), raising files a
 *                               central approval proposal first
 * A surface using this adapter owns no mode list, no permission, no audit and
 * no switch logic — it renders the structured outcome below.
 */
import type { ModeRegistry } from '../../../../packages/code/shared/src/modes/ModeRegistry.js';
import type { ModeSwitchService } from '../../../../packages/code/shared/src/modes/ModeSwitchService.js';
import { ModeSpecError } from '../../../../packages/code/shared/src/modes/ModeSpec.js';
import type { ModeState } from '../../../../packages/code/shared/src/modes/ModeState.js';
import type { ModeAuthoringService } from '../../../../packages/code/shared/src/modes/ModeAuthoringService.js';
import type { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';
import { legacyTierNameToTier } from './OperationalModeBridge.js';
import type { ModeAuthority } from './ModeAuthority.js';
import type { CentralApprovalPort, ModeApprovalGateway } from '../../../../packages/code/shared/src/modes/integration/ModeApprovalGateway.js';
import { escalationRisk } from '../../../../packages/code/shared/src/modes/integration/ModeApprovalGateway.js';

export type ModeCommandOutcome =
  | {
      kind: 'state';
      /** Null when the host session has no mode bound yet. */
      state: ModeState | null;
      authorityTier: SecurityTier;
    }
  | { kind: 'switch-pending'; requestId: string; target: string; state: ModeState }
  | { kind: 'switch-staged'; requestId: string; target: string; state: ModeState }
  | { kind: 'authority-lowered'; from: SecurityTier; to: SecurityTier }
  | { kind: 'authority-pending-approval'; proposalId: string; from: SecurityTier; to: SecurityTier }
  | { kind: 'unknown-mode'; token: string; knownModes: readonly string[] }
  /** §13 authoring outcomes — routed through ModeAuthoringService. */
  | { kind: 'draft-created'; draftId: string; preview: string; modeId: string }
  | { kind: 'draft-invalid'; detail: string }
  | { kind: 'activation-pending'; proposalId: string; draftId: string; modeId: string }
  | { kind: 'mode-activated'; modeId: string; state: ModeState | null }
  | { kind: 'mode-rollback'; modeId: string; version: number }
  | { kind: 'proposal-resolved'; ref: string; approved: boolean };

export class ModeCommandAdapter {
  /** Authority raises pending centrally: proposalId -> the tier they raise to. */
  private readonly pendingRaises = new Map<string, SecurityTier>();

  constructor(
    private readonly deps: {
      readonly registry: ModeRegistry;
      readonly switchService: ModeSwitchService;
      readonly authority: ModeAuthority;
      readonly central: CentralApprovalPort;
      readonly authoring: ModeAuthoringService;
      readonly gateway: ModeApprovalGateway;
    },
  ) {}

  /** Deterministic token resolution: mode id first, then legacy tier name. */
  resolveToken(
    token: string,
  ): { kind: 'mode-id'; id: string } | { kind: 'legacy-tier'; tier: SecurityTier } | { kind: 'unknown' } {
    const trimmed = token.trim();
    if (this.deps.registry.has(trimmed)) return { kind: 'mode-id', id: trimmed };
    const tier = legacyTierNameToTier(trimmed);
    if (tier) return { kind: 'legacy-tier', tier };
    return { kind: 'unknown' };
  }

  /** The shared catalog ids — surfaces never keep a list of their own. */
  listModeIds(): readonly string[] {
    return this.deps.registry.list().map((spec) => spec.id);
  }

  /** The live authority ceiling, for audit surfaces and state reports. */
  currentAuthorityTier(): SecurityTier {
    return this.deps.authority.currentCeiling();
  }

  /** The /mode report: shared mode state plus the live authority ceiling. */
  state(sessionId: string): Extract<ModeCommandOutcome, { kind: 'state' }> {
    let state: ModeState | null = null;
    try {
      state = this.deps.switchService.getState(sessionId);
    } catch (error) {
      if (!(error instanceof ModeSpecError)) throw error;
      // No mode bound to this session yet — report authority only.
    }
    return {
      kind: 'state',
      state,
      authorityTier: this.deps.authority.currentCeiling(),
    };
  }

  /** Handle /mode <token>. The sessionId comes from the host — never invented. */
  async handleCommand(input: {
    readonly sessionId: string;
    readonly token: string;
    readonly actor: string;
    readonly reason?: string;
  }): Promise<ModeCommandOutcome> {
    // §13 authoring subcommands — the create/activate/rollback loop.
    if (input.token.startsWith('create ')) {
      return this.handleAuthoringCreate(input.sessionId, input.actor, input.token.slice('create '.length).trim());
    }
    if (input.token.startsWith('activate ')) {
      return this.handleAuthoringActivate(input.actor, input.token.slice('activate '.length).trim());
    }
    if (input.token.startsWith('rollback ')) {
      return this.handleAuthoringRollback(input.actor, input.token.slice('rollback '.length).trim());
    }
    // Central approval loop: /modes approve|reject <ref>.
    if (input.token.startsWith('approve ') || input.token.startsWith('reject ')) {
      const parts = input.token.split(/\s+/);
      this.resolveProposalByRef(parts[1].trim(), parts[0] === 'approve', input.actor);
      return { kind: 'proposal-resolved', ref: parts[1].trim(), approved: parts[0] === 'approve' };
    }

    const resolved = this.resolveToken(input.token);
    if (resolved.kind === 'unknown') {
      return {
        kind: 'unknown-mode',
        token: input.token,
        knownModes: this.deps.registry.list().map((spec) => spec.id),
      };
    }
    if (resolved.kind === 'mode-id') {
      const sessionState = this.deps.switchService.getState(input.sessionId);
      const result = await this.deps.switchService.requestSwitch({
        type: 'switch',
        sessionId: input.sessionId,
        targetModeId: resolved.id,
        reason: input.reason,
        expectedVersion: sessionState.version,
        idempotencyKey: `mode-command:${input.actor}:${resolved.id}:${sessionState.version}`,
        requestedBy: input.actor,
        auto: false,
        pinnedVersion: undefined,
      });
      if (result.status === 'pending') {
        return { kind: 'switch-pending', requestId: result.requestId, target: resolved.id, state: result.state };
      }
      return { kind: 'switch-staged', requestId: result.requestId, target: resolved.id, state: result.state };
    }

    // Legacy tier name: a user-authority ceiling change (§10.3).
    const to = resolved.tier;
    const from = this.deps.authority.currentCeiling();
    if (from === to) {
      return { kind: 'authority-lowered', from, to };
    }
    if (this.deps.authority.isEscalation(to)) {
      // Raising authority rides the central approval flow before it lands.
      const proposalId = await this.deps.central.submitProposal({
        subsystemId: 'modes.authority',
        target: `authority:${to}`,
        change: { from, to },
        rationale: input.reason ?? `authority ceiling ${from} -> ${to}`,
        expectedOutcome: `user authority ceiling becomes ${to}`,
        riskLevel: escalationRisk(from, to),
        proposedBy: input.actor,
        sessionId: input.sessionId,
      });
      this.pendingRaises.set(proposalId, to);
      return { kind: 'authority-pending-approval', proposalId, from, to };
    }
    // Lowering is automatic (§10.3) — apply and dual-write.
    this.deps.authority.applyAuthorityChange(to, input.actor, 'lowered via legacy /mode alias');
    return { kind: 'authority-lowered', from, to };
  }

  /** `/modes create <natural language>` — LLM drafts, domain validates. */
  private async handleAuthoringCreate(
    sessionId: string,
    actor: string,
    naturalLanguage: string,
  ): Promise<ModeCommandOutcome> {
    if (!naturalLanguage) {
      return {
        kind: 'draft-invalid',
        detail: 'usage: /modes create <description in your own words>',
      };
    }
    try {
      const draft = await this.deps.authoring.create_draft(
        { sessionId, requestedBy: actor, naturalLanguage },
        this.deps.authority.currentCeiling(),
      );
      return { kind: 'draft-created', draftId: draft.draftId, preview: draft.preview, modeId: draft.spec.id };
    } catch (error) {
      if (error instanceof ModeSpecError) {
        return { kind: 'draft-invalid', detail: error.message };
      }
      throw error;
    }
  }

  /** `/modes activate <draftId>` — approval rides the central flow when needed. */
  private async handleAuthoringActivate(actor: string, draftId: string): Promise<ModeCommandOutcome> {
    if (!draftId) {
      return { kind: 'draft-invalid', detail: 'usage: /modes activate <draftId>' };
    }
    try {
      const result = await this.deps.authoring.activate_draft(draftId, {
        actorId: actor,
        ceiling: this.deps.authority.currentCeiling(),
      });
      if (result.approvalRequired) {
        return {
          kind: 'activation-pending',
          proposalId: result.proposalId as string,
          draftId,
          modeId: (result.view as { id?: string } | null)?.id ?? draftId,
        };
      }
      return { kind: 'mode-activated', modeId: result.view?.id ?? draftId, state: null };
    } catch (error) {
      if (error instanceof ModeSpecError) {
        return { kind: 'draft-invalid', detail: error.message };
      }
      throw error;
    }
  }

  /** `/modes rollback <modeId> <version>` — new activation, history intact. */
  private async handleAuthoringRollback(actor: string, rest: string): Promise<ModeCommandOutcome> {
    const parts = rest.trim().split(/\s+/);
    if (parts.length !== 2 || !/^\d+$/.test(parts[1] ?? '')) {
      return { kind: 'draft-invalid', detail: 'usage: /modes rollback <modeId> <version>' };
    }
    try {
      const view = await this.deps.authoring.rollback(parts[0], Number(parts[1]), {
        actorId: actor,
        ceiling: this.deps.authority.currentCeiling(),
      });
      return { kind: 'mode-rollback', modeId: view.id, version: view.version };
    } catch (error) {
      if (error instanceof ModeSpecError) {
        return { kind: 'draft-invalid', detail: error.message };
      }
      throw error;
    }
  }

  /** Wire central decisions: an approved authority raise applies for real. */

  /**
   * Resolve a central proposal by ANY reference the user can see: the
   * proposal id itself, or the switch requestId shown in the /modes replies.
   * Throws INVALID_SPEC when the ref matches nothing pending.
   */
  resolveProposalByRef(ref: string, approved: boolean, actor: string): void {
    this.deps.gateway.resolveByRef(ref, approved, actor);
  }

  /** Pending central approvals, for the /modes report. */
  pendingApprovals(): readonly { readonly ref: string; readonly proposalId: string; readonly target: string; readonly kind: string }[] {
    return this.deps.gateway.pendingRefs();
  }

  attachAuthorityApprovals(): () => void {
    return this.deps.central.onDecision((decision) => {
      this.dispatchCentralDecision(decision);
    });
  }

  /** Route one central decision to its consumer (authority or authoring). */
  dispatchCentralDecision(decision: { proposalId: string; approved: boolean; resolvedBy: string }): void {
    const raise = this.pendingRaises.get(decision.proposalId);
    if (raise !== undefined) {
      this.pendingRaises.delete(decision.proposalId);
      if (decision.approved) {
        this.deps.authority.applyAuthorityChange(raise, decision.resolvedBy, 'central approval');
      }
      return;
    }
    this.deps.authoring.dispatchCentralDecision(decision);
  }
}
