/**
 * LegacyModeCommandAdapter — what a legacy /mode command becomes in the new
 * system (MIGRATION-MAP Eixo 1/2, PLAN §14.5).
 *
 * Old habits keep working through deterministic aliasing — never through a
 * second source of truth:
 *   /mode                     → the shared ModeState + current authority
 *   /mode core/plan           → a real ModeCommand through ModeSwitchService
 *   /mode BUILD (legacy tier) → a user-authority ceiling change: lowering
 *                               applies immediately (§10.3), raising files a
 *                               central approval proposal first
 * A surface using this adapter owns no mode list, no permission, no audit and
 * no switch logic — it renders the structured outcome below.
 */
import type { ModeRegistry } from '../ModeRegistry.js';
import type { ModeSwitchService } from '../ModeSwitchService.js';
import { ModeSpecError } from '../ModeSpec.js';
import type { ModeState } from '../ModeState.js';
import type { SecurityTier } from '../SecurityTier.js';
import { legacyTierNameToTier } from './OperationalModeBridge.js';
import type { LegacyAuthorityBridge } from './LegacyAuthorityBridge.js';
import type { CentralApprovalPort } from './ModeApprovalGateway.js';
import { escalationRisk } from './ModeApprovalGateway.js';

export type ModeCommandOutcome =
  | {
      kind: 'state';
      /** Null when the host session has no mode bound yet. */
      state: ModeState | null;
      authorityTier: SecurityTier;
      authorityLegacyName: string;
    }
  | { kind: 'switch-pending'; requestId: string; target: string; state: ModeState }
  | { kind: 'switch-staged'; requestId: string; target: string; state: ModeState }
  | { kind: 'authority-lowered'; from: SecurityTier; to: SecurityTier }
  | { kind: 'authority-pending-approval'; proposalId: string; from: SecurityTier; to: SecurityTier }
  | { kind: 'unknown-mode'; token: string; knownModes: readonly string[] };

export class LegacyModeCommandAdapter {
  /** Authority raises pending centrally: proposalId -> the tier they raise to. */
  private readonly pendingRaises = new Map<string, SecurityTier>();

  constructor(
    private readonly deps: {
      readonly registry: ModeRegistry;
      readonly switchService: ModeSwitchService;
      readonly authority: LegacyAuthorityBridge;
      readonly central: CentralApprovalPort;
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
      authorityLegacyName: this.deps.authority.legacyName(),
    };
  }

  /** Handle /mode <token>. The sessionId comes from the host — never invented. */
  async handleCommand(input: {
    readonly sessionId: string;
    readonly token: string;
    readonly actor: string;
    readonly reason?: string;
  }): Promise<ModeCommandOutcome> {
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
        idempotencyKey: `legacy-adapter:${input.actor}:${resolved.id}:${sessionState.version}`,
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

  /** Wire central decisions: an approved authority raise applies for real. */
  attachAuthorityApprovals(): () => void {
    return this.deps.central.onDecision((decision) => {
      if (!decision.approved) {
        this.pendingRaises.delete(decision.proposalId);
        return;
      }
      const to = this.pendingRaises.get(decision.proposalId);
      if (!to) return;
      this.pendingRaises.delete(decision.proposalId);
      this.deps.authority.applyAuthorityChange(to, decision.resolvedBy, 'central approval');
    });
  }
}
