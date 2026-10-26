import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';

import { findProjectRoot } from '../../../shared/config/configHelpers.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { resolveProofLedgerOnce } from '../../execution/infrastructure/proof/ProofLedgerComposition.js';
import type { ProofEventAppendInput, ProofLedgerService } from '../../execution/infrastructure/proof/ProofLedgerService.js';

/**
 * The reasoning-effort law, runtime-authoritative.
 *
 * Surfaces let the user ask for any level; the ENGINE clamps the ask against
 * the profile's cap before the level is normalized for routing. The pure
 * `decideReasoningEffort` below is the single law — apps/shared mirrors it for
 * the desktop picker, and a drift-guard test keeps the two identical. Internal
 * scale aliases (standard/light/…) rank on the same ladder so every surface's
 * vocabulary meets the same cap.
 */

export const USER_REASONING_EFFORT_SCALE = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
] as const;

/** Runtime-scale and historical aliases ranked onto the user ladder. */
const EFFORT_ALIASES: Readonly<Record<string, number>> = {
  light: 2,
  fast: 2,
  deep: 4,
  heavy: 4,
  massive: 7,
  ultracode: 7,
  'ultra-code': 7,
  standard: 3,
};

export type ReasoningEffortDecisionReason = 'as-requested' | 'capped' | 'fallback';

export interface ReasoningEffortGovernedDecision {
  requested: string;
  applied: string;
  reason: ReasoningEffortDecisionReason;
  cap: string;
}

/** Cost rank on the user ladder; `none` is 0, unknown values are -1. */
export function reasoningEffortRank(effort: string): number {
  const normalized = String(effort || '').trim().toLowerCase();
  const scaleIndex = (USER_REASONING_EFFORT_SCALE as readonly string[]).indexOf(normalized);

  if (scaleIndex >= 0) {
    return scaleIndex;
  }

  return EFFORT_ALIASES[normalized] ?? -1;
}

/**
 * The law for one effort pick: `none` (thinking off) is never forced upward,
 * an unrecognized value falls back to the default, and a level above the cap
 * clamps down to it. Every verdict is explainable from `reason` alone.
 */
export function decideReasoningEffort(
  requested: string,
  options: { cap?: null | string; defaultEffort?: null | string } = {},
): ReasoningEffortGovernedDecision {
  const cap = String(options.cap ?? '').trim().toLowerCase();
  const defaultEffort = String(options.defaultEffort || 'medium').trim().toLowerCase();
  const value = String(requested || '').trim().toLowerCase() || defaultEffort;

  if (value !== 'none' && reasoningEffortRank(value) < 0) {
    return { applied: defaultEffort, cap, reason: 'fallback', requested };
  }

  const capRank = reasoningEffortRank(cap);

  if (value !== 'none' && capRank > 0 && reasoningEffortRank(value) > capRank) {
    return { applied: cap, cap, reason: 'capped', requested };
  }

  return { applied: value, cap, reason: 'as-requested', requested };
}

// ── Governance service ──────────────────────────────────────────────────────

export type ReasoningEffortCapReader = () => string;

export interface ZavorthEffortGovernanceDeps {
  readCap?: ReasoningEffortCapReader;
  /** Central proof ledger; production resolves the container singleton lazily. */
  ledger?: Pick<ProofLedgerService, 'append'> | null;
  now?: () => number;
}

export interface ReasoningEffortGovernanceContext {
  runId: null | string;
  surface?: string;
}

const CAP_CACHE_TTL_MS = 10_000;
const RECEIPT_DEDUPE_LIMIT = 128;

/** The profile's cap, from the same raw YAML the config bridge writes. */
function defaultReadCap(): string {
  if (process.env.JEST_WORKER_ID) {
    return '';
  }

  try {
    const root = findProjectRoot();
    const filePath = path.join(root, 'zavorth.yml');

    if (!fs.existsSync(filePath)) {
      return '';
    }

    const loaded = yaml.load(fs.readFileSync(filePath, 'utf8'));
    const reasoning = loaded && typeof loaded === 'object' ? (loaded as { reasoning?: unknown }).reasoning : null;
    const cap = reasoning && typeof reasoning === 'object' ? (reasoning as { effort_cap?: unknown }).effort_cap : null;

    return typeof cap === 'string' ? cap.trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

/**
 * Applies the law on the run path: reads the cap (cached), clamps the pick,
 * and leaves an auditable receipt in the central proof ledger the first time
 * a given adjustment lands on a run. Ledger failures never break the run.
 */
export class ZavorthEffortGovernanceService {
  private readonly readCap: ReasoningEffortCapReader;
  private readonly ledger: Pick<ProofLedgerService, 'append'> | null;
  private readonly now: () => number;
  private cachedCap: null | string = null;
  private cachedCapAt = 0;
  private readonly receiptedForRun = new Map<string, string>();

  constructor(deps: ZavorthEffortGovernanceDeps = {}) {
    this.readCap = deps.readCap ?? defaultReadCap;
    this.ledger = deps.ledger !== undefined ? deps.ledger : process.env.JEST_WORKER_ID ? null : resolveProofLedgerOnce();
    this.now = deps.now ?? Date.now;
  }

  public governUserEffortLevel(
    requested: string,
    ctx: ReasoningEffortGovernanceContext,
  ): ReasoningEffortGovernedDecision {
    const decision = decideReasoningEffort(requested, { cap: this.resolveCap() });

    if (decision.reason !== 'as-requested' && ctx.runId) {
      this.recordReceipt(decision, ctx);
    }

    return decision;
  }

  private resolveCap(): string {
    const now = this.now();

    if (this.cachedCap === null || now - this.cachedCapAt > CAP_CACHE_TTL_MS) {
      this.cachedCap = this.readCap();
      this.cachedCapAt = now;
    }

    return this.cachedCap;
  }

  /** One receipt per run per distinct verdict — a multi-request run does not spam the ledger. */
  private recordReceipt(decision: ReasoningEffortGovernedDecision, ctx: ReasoningEffortGovernanceContext): void {
    const receiptKey = `${decision.requested}>${decision.applied}:${decision.reason}:${decision.cap}`;

    if (this.receiptedForRun.get(ctx.runId as string) === receiptKey) {
      return;
    }

    this.receiptedForRun.set(ctx.runId as string, receiptKey);

    if (this.receiptedForRun.size > RECEIPT_DEDUPE_LIMIT) {
      const oldest = this.receiptedForRun.keys().next().value;

      if (typeof oldest === 'string') {
        this.receiptedForRun.delete(oldest);
      }
    }

    if (!this.ledger) {
      return;
    }

    const event: ProofEventAppendInput = {
      runId: ctx.runId,
      kind: 'runtime',
      surface: ctx.surface || 'agent-run',
      title: 'Reasoning effort governed',
      summary: `${decision.requested} → ${decision.applied} (${decision.reason})`,
      status: 'ok',
      riskLevel: 'low',
      approvalId: null,
      artifacts: [],
      source: 'effort-governance',
      metadata: {
        requested: decision.requested,
        applied: decision.applied,
        reason: decision.reason,
        cap: decision.cap,
      },
    };

    try {
      this.ledger.append(event);
    } catch (error: unknown) {
      logger.warn('[ZavorthEffortGovernanceService] Failed to record effort receipt:', error);
    }
  }
}
