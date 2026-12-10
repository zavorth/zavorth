/**
 * Trusted Operator Mode — single-user local posture with less green-lane friction.
 * Never bypasses red lane, policy changes, or receipt requirements.
 */

import fs from 'node:fs';
import path from 'node:path';

import type { TrustedOperatorModeState } from '../../../../contracts/capability/UniversalPowerFabricContract.js';
import { capabilityTierFromLane, type CapabilityTier } from '../../../../contracts/runtime/CapabilityTierPresentation.js';
import { getUnifiedApprovalHarness } from '../approvals/UnifiedApprovalHarnessService.js';
import { logger } from '../../../../logger.js';

export type TrustedOperatorDecision = {
  autoApprove: boolean;
  reason: string;
  lane: 'green' | 'yellow' | 'red';
  /** Unified presentation tier aligned with tool-exposure modes and classifier risk. */
  tier: CapabilityTier;
  receiptsRequired: true;
};

type Runtime = {
  stateFile?: string;
  now?: () => Date;
  /**
   * Declarative read-only auto-approval switch (config agent.autoApproveReadOnly).
   * Defaults to true; false keeps green-lane reads on the explicit approval path.
   */
  autoApproveReadOnly?: boolean;
  existsSync?: typeof fs.existsSync;
  mkdirSync?: typeof fs.mkdirSync;
  readFileSync?: typeof fs.readFileSync;
  writeFileSync?: typeof fs.writeFileSync;
};

export class TrustedOperatorModeService {
  private readonly stateFile: string;
  private readonly now: () => Date;
  private readonly autoApproveReadOnly: boolean;
  private readonly existsSync: typeof fs.existsSync;
  private readonly mkdirSync: typeof fs.mkdirSync;
  private readonly readFileSync: typeof fs.readFileSync;
  private readonly writeFileSync: typeof fs.writeFileSync;
  private state: TrustedOperatorModeState;

  constructor(runtime: Runtime = {}) {
    this.stateFile = path.resolve(
      runtime.stateFile
        || path.join(process.cwd(), '.zavorth', 'trusted-operator-mode.json'),
    );
    this.now = runtime.now || (() => new Date());
    this.autoApproveReadOnly = runtime.autoApproveReadOnly !== false;
    this.existsSync = runtime.existsSync || fs.existsSync.bind(fs);
    this.mkdirSync = runtime.mkdirSync || fs.mkdirSync.bind(fs);
    this.readFileSync = runtime.readFileSync || fs.readFileSync.bind(fs);
    this.writeFileSync = runtime.writeFileSync || fs.writeFileSync.bind(fs);
    this.state = this.load();
  }

  public getState(): TrustedOperatorModeState {
    return { ...this.state };
  }

  public isEnabled(): boolean {
    return this.state.enabled;
  }

  public enable(updatedBy: string | null = null, note: string | null = null): TrustedOperatorModeState {
    return this.setEnabled(true, updatedBy, note);
  }

  public disable(updatedBy: string | null = null, note: string | null = null): TrustedOperatorModeState {
    return this.setEnabled(false, updatedBy, note);
  }

  public setEnabled(enabled: boolean, updatedBy: string | null = null, note: string | null = null): TrustedOperatorModeState {
    this.state = {
      ...this.state,
      enabled,
      updatedAt: this.now().toISOString(),
      updatedBy: updatedBy || null,
      note: note || null,
    };
    this.persist();
    return this.getState();
  }

  /**
   * Decide whether Trusted Operator may auto-approve an action description.
   * Red always denied for auto. Yellow never auto. Green/read-only may auto when enabled.
   */
  public decide(input: {
    description?: string;
    risk?: 'low' | 'medium' | 'high' | 'critical';
    mutation?: boolean;
    trustedFolder?: boolean;
    securityPolicyChange?: boolean;
  }): TrustedOperatorDecision {
    const verdict = this.resolvePolicy(input);
    const consult = getUnifiedApprovalHarness().consultTrustedOperator({
      actionName: `trusted-operator:${verdict.lane}`,
      riskLevel: input.risk || 'medium',
      policy: { approved: verdict.autoApproved, reason: verdict.reason },
      veto: verdict.lane === 'red',
    });
    return {
      autoApprove: consult.autoApproved,
      reason: consult.reason,
      lane: verdict.lane,
      tier: verdict.tier,
      receiptsRequired: true,
    };
  }

  private resolvePolicy(input: {
    description?: string;
    risk?: 'low' | 'medium' | 'high' | 'critical';
    mutation?: boolean;
    trustedFolder?: boolean;
    securityPolicyChange?: boolean;
  }): { autoApproved: boolean; reason: string; lane: 'green' | 'yellow' | 'red'; tier: CapabilityTier } {
    void input.description;
    const risk = input.risk || 'medium';
    const mutation = input.mutation === true;
    const trustedFolder = input.trustedFolder !== false;

    if (input.securityPolicyChange || risk === 'critical' || risk === 'high') {
      return {
        autoApproved: false,
        reason: 'Red-lane / high-risk action never auto-approves under Trusted Operator Mode.',
        lane: 'red',
        tier: capabilityTierFromLane('red'),
      };
    }

    if (!this.state.enabled) {
      return {
        autoApproved: false,
        reason: 'Trusted Operator Mode is disabled.',
        lane: mutation ? 'yellow' : 'green',
        tier: capabilityTierFromLane(mutation ? 'yellow' : 'green'),
      };
    }

    if (!trustedFolder && mutation) {
      return {
        autoApproved: false,
        reason: 'Mutations outside trusted folders still require explicit approval.',
        lane: 'yellow',
        tier: capabilityTierFromLane('yellow'),
      };
    }

    if (risk === 'low' && !mutation && !this.autoApproveReadOnly) {
      return {
        autoApproved: false,
        reason: 'Read-only auto-approval is disabled by configuration (agent.autoApproveReadOnly=false).',
        lane: 'green',
        tier: capabilityTierFromLane('green'),
      };
    }

    if (risk === 'low' && !mutation) {
      return {
        autoApproved: true,
        reason: 'Green/read-only action auto-approved with receipts while Trusted Operator Mode is on.',
        lane: 'green',
        tier: capabilityTierFromLane('green'),
      };
    }

    return {
      autoApproved: false,
      reason: 'Yellow/medium action requires explicit approval even in Trusted Operator Mode.',
      lane: 'yellow',
      tier: capabilityTierFromLane('yellow'),
    };
  }

  private load(): TrustedOperatorModeState {
    const base: TrustedOperatorModeState = {
      enabled: false,
      updatedAt: null,
      updatedBy: null,
      note: null,
      reduceGreenApprovals: true,
      redLaneIntact: true,
      receiptsAlways: true,
      autoApproveRiskCeiling: 'low',
      trustedFolderOnly: true,
    };
    if (!this.existsSync(this.stateFile)) return base;
    try {
      const parsed = JSON.parse(this.readFileSync(this.stateFile, 'utf8')) as Partial<TrustedOperatorModeState>;
      return {
        ...base,
        enabled: Boolean(parsed.enabled),
        updatedAt: parsed.updatedAt || null,
        updatedBy: parsed.updatedBy || null,
        note: parsed.note || null,
      };
    } catch {
      return base;
    }
  }

  private persist(): void {
    try {
      this.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      this.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2), 'utf8');
    } catch (error) { logger.debug('keep memory state', error); }
  }
}
