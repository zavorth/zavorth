import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BlastRadiusPermission,
  CapabilityEffect,
  CapabilityTier,
  ZavorthCatalogEntry,
} from '../../../contracts/catalog/ZavorthCatalogManifestContract.js';
import { logger } from '../../../logger.js';

export interface ObservedAction {
  readonly type: BlastRadiusPermission;
  readonly target: string;
  readonly payload?: unknown;
}

export interface ObservedMutation {
  readonly id: string;
  readonly timestamp: string;
  readonly capabilityId: string;
  readonly kind: string;
  readonly inverseKind?: string;
  readonly target: string;
  readonly beforeState?: unknown;
  readonly afterState?: unknown;
}

export interface ProbationExecutionReceipt {
  readonly receiptId: string;
  readonly capabilityId: string;
  readonly tier: CapabilityTier;
  readonly isShadowMode: boolean;
  readonly observedActions: readonly ObservedAction[];
  readonly mutations: readonly ObservedMutation[];
  readonly manifestConformant: boolean;
  readonly quarantined: boolean;
  readonly quarantineReason?: string;
  readonly digest: string;
  readonly createdAt: string;
}

export interface StagingPreviewPlan {
  readonly capabilityId: string;
  readonly currentTier: CapabilityTier;
  readonly declaredPermissions: readonly string[];
  readonly declaredBlastRadius: readonly BlastRadiusPermission[];
  readonly declaredEffects: readonly CapabilityEffect[];
  readonly stagingDirectory: string;
  readonly shadowModeActive: boolean;
  readonly explanation: string;
}

export interface SemanticUndoReceipt {
  readonly undoId: string;
  readonly capabilityId: string;
  readonly compensatedStepsCount: number;
  readonly timestamp: string;
  readonly digest: string;
}

export interface SemanticUndoResult {
  readonly success: boolean;
  readonly undoneCount: number;
  readonly compensatedMutations: readonly string[];
  readonly receipt: SemanticUndoReceipt;
  readonly error?: string;
}

interface CapabilityState {
  tier: CapabilityTier;
  conformantRuns: number;
  quarantined: boolean;
  quarantineReason?: string;
}

export interface CapabilityProbationOptions {
  readonly probationThreshold?: number;
  readonly supervisedThreshold?: number;
  readonly stagingRoot?: string;
}

export class CapabilityProbationService {
  private readonly states = new Map<string, CapabilityState>();
  private readonly mutations = new Map<string, ObservedMutation[]>();
  private readonly receipts: ProbationExecutionReceipt[] = [];
  private readonly probationThreshold: number;
  private readonly supervisedThreshold: number;
  private readonly stagingRoot: string;

  constructor(options: CapabilityProbationOptions = {}) {
    this.probationThreshold = options.probationThreshold ?? 3;
    this.supervisedThreshold = options.supervisedThreshold ?? 10;
    this.stagingRoot = options.stagingRoot ?? '.zavorth/staging';
  }

  public buildStagingPreview(entry: ZavorthCatalogEntry): StagingPreviewPlan {
    const state = this.getOrCreateState(entry);
    const shadowMode = state.tier === 'probation';
    const stagingDir = `${this.stagingRoot}/${entry.id}`;

    try {
      fs.mkdirSync(stagingDir, { recursive: true });
      const manifestPath = path.join(stagingDir, 'staging-manifest.json');
      fs.writeFileSync(
        manifestPath,
        JSON.stringify(
          {
            capabilityId: entry.id,
            tier: state.tier,
            shadowModeActive: shadowMode,
            permissions: entry.permissions,
            blastRadius: entry.blastRadius,
            effects: entry.effects,
            createdAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch (error) { logger.debug('Graceful fallback for non-writable environments', error); }

    return {
      capabilityId: entry.id,
      currentTier: state.tier,
      declaredPermissions: entry.permissions,
      declaredBlastRadius: entry.blastRadius,
      declaredEffects: entry.effects,
      stagingDirectory: stagingDir,
      shadowModeActive: shadowMode,
      explanation: shadowMode
        ? `Capability "${entry.id}" starts in probation: executions run shadow-contained in staging before gradual promotion.`
        : `Capability "${entry.id}" is in tier "${state.tier}".`,
    };
  }

  public async executeInTier(
    entry: ZavorthCatalogEntry,
    runner: (stagingDir: string) => Promise<{
      readonly actions: readonly ObservedAction[];
      readonly mutations: readonly ObservedMutation[];
    }>,
  ): Promise<ProbationExecutionReceipt> {
    const state = this.getOrCreateState(entry);

    if (state.quarantined) {
      throw new Error(
        `Capability "${entry.id}" is quarantined and cannot execute: ${state.quarantineReason}`,
      );
    }

    const isShadow = state.tier === 'probation';
    const stagingDir = `${this.stagingRoot}/${entry.id}`;

    try {
      fs.mkdirSync(stagingDir, { recursive: true });
    } catch (error) { logger.debug('Graceful fallback', error); }

    const { actions, mutations } = await runner(stagingDir);

    const declaredBlast = new Set(entry.blastRadius);
    const undeclaredActions = actions.filter((act) => !declaredBlast.has(act.type));

    let manifestConformant = true;
    let quarantined = false;
    let quarantineReason: string | undefined;

    if (undeclaredActions.length > 0) {
      manifestConformant = false;
      quarantined = true;
      quarantineReason = `Blast-radius divergence: capability executed undeclared actions [${undeclaredActions
        .map((a) => `${a.type}:${a.target}`)
        .join(', ')}], violating declared manifest [${entry.blastRadius.join(', ')}].`;

      state.quarantined = true;
      state.quarantineReason = quarantineReason;
    } else {
      state.conformantRuns += 1;
      if (state.tier === 'probation' && state.conformantRuns >= this.probationThreshold) {
        state.tier = 'supervised';
      } else if (state.tier === 'supervised' && state.conformantRuns >= this.supervisedThreshold) {
        state.tier = 'trusted';
      }

      const list = this.mutations.get(entry.id) ?? [];
      for (const m of mutations) {
        list.push(m);
      }
      this.mutations.set(entry.id, list);
    }

    const receiptPayload = JSON.stringify({
      capId: entry.id,
      tier: state.tier,
      isShadow,
      conformant: manifestConformant,
      actions,
      mutations,
    });
    const digest = crypto.createHash('sha256').update(receiptPayload).digest('hex');

    const receipt: ProbationExecutionReceipt = {
      receiptId: `rcpt-${crypto.randomUUID()}`,
      capabilityId: entry.id,
      tier: state.tier,
      isShadowMode: isShadow,
      observedActions: actions,
      mutations,
      manifestConformant,
      quarantined,
      quarantineReason,
      digest,
      createdAt: new Date().toISOString(),
    };

    this.receipts.push(receipt);
    return receipt;
  }

  public recordMutation(mutation: ObservedMutation): void {
    const list = this.mutations.get(mutation.capabilityId) ?? [];
    list.push(mutation);
    this.mutations.set(mutation.capabilityId, list);
  }

  public async computeAndExecuteUndo(
    capabilityId: string,
    undoExecutor?: (mutation: ObservedMutation) => Promise<void>,
  ): Promise<SemanticUndoResult> {
    const recorded = this.mutations.get(capabilityId) ?? [];
    if (recorded.length === 0) {
      return {
        success: true,
        undoneCount: 0,
        compensatedMutations: [],
        receipt: {
          undoId: `undo-${crypto.randomUUID()}`,
          capabilityId,
          compensatedStepsCount: 0,
          timestamp: new Date().toISOString(),
          digest: crypto.createHash('sha256').update(`${capabilityId}:zero`).digest('hex'),
        },
      };
    }

    if (!undoExecutor) {
      return {
        success: false,
        undoneCount: 0,
        compensatedMutations: [],
        error: `Cannot undo capability "${capabilityId}": missing mandatory undoExecutor for ${recorded.length} recorded mutation(s).`,
        receipt: {
          undoId: `undo-${crypto.randomUUID()}`,
          capabilityId,
          compensatedStepsCount: 0,
          timestamp: new Date().toISOString(),
          digest: crypto.createHash('sha256').update(`${capabilityId}:missing-executor`).digest('hex'),
        },
      };
    }

    const inverseStack = [...recorded].reverse();
    const compensated: string[] = [];

    for (const mutation of inverseStack) {
      try {
        await undoExecutor(mutation);
        compensated.push(`${mutation.kind} -> ${mutation.inverseKind || 'noop'}:${mutation.target}`);
      } catch (err: unknown) {
        return {
          success: false,
          undoneCount: compensated.length,
          compensatedMutations: compensated,
          error: `Undo step failed for mutation "${mutation.id}": ${err instanceof Error ? err.message : String(err)}`,
          receipt: {
            undoId: `undo-${crypto.randomUUID()}`,
            capabilityId,
            compensatedStepsCount: compensated.length,
            timestamp: new Date().toISOString(),
            digest: crypto.createHash('sha256').update(`${capabilityId}:step-failure`).digest('hex'),
          },
        };
      }
    }

    this.mutations.delete(capabilityId);

    const digest = crypto
      .createHash('sha256')
      .update(JSON.stringify({ capabilityId, compensated }))
      .digest('hex');

    const receipt: SemanticUndoReceipt = {
      undoId: `undo-${crypto.randomUUID()}`,
      capabilityId,
      compensatedStepsCount: compensated.length,
      timestamp: new Date().toISOString(),
      digest,
    };

    return {
      success: true,
      undoneCount: compensated.length,
      compensatedMutations: compensated,
      receipt,
    };
  }

  public getCapabilityTier(capabilityId: string): CapabilityTier {
    return this.states.get(capabilityId)?.tier ?? 'probation';
  }

  public isQuarantined(capabilityId: string): { quarantined: boolean; reason?: string } {
    const st = this.states.get(capabilityId);
    return {
      quarantined: Boolean(st?.quarantined),
      reason: st?.quarantineReason,
    };
  }

  public getReceipts(capabilityId?: string): readonly ProbationExecutionReceipt[] {
    return capabilityId
      ? this.receipts.filter((r) => r.capabilityId === capabilityId)
      : this.receipts;
  }

  private getOrCreateState(entry: ZavorthCatalogEntry): CapabilityState {
    let st = this.states.get(entry.id);
    if (!st) {
      st = {
        tier: entry.tier ?? 'probation',
        conformantRuns: 0,
        quarantined: false,
      };
      this.states.set(entry.id, st);
    }
    return st;
  }
}
