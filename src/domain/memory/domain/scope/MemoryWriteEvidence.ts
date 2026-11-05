/**
 * Evidence of a memory write — what the system knows before it decides where
 * the memory belongs.
 *
 * The decision is a function of the evidence gathered for that write, never a
 * guess made from a single signal. Two rules shape it:
 *
 * - Project evidence always wins. A fact bound to a project that reaches the
 *   personal profile would be visible to every other project of the operator.
 * - Promotion to the personal profile is asymmetric. Writing into the profile
 *   is easy to undo (the doctor demotes it), writing a project fact into the
 *   profile is a leak. So the profile needs strong evidence, and the absence
 *   of evidence never discards a memory: the worst case is a memory stored in
 *   the most specific scope, where it stays readable and stays correct.
 */

import type { MemoryScopeLevel } from './MemoryScope.js';

/** The two levels a persisted memory can live in. */
export type MemoryWriteLevel = Extract<MemoryScopeLevel, 'anchor' | 'profile'>;

/**
 * The verdict of the pluggable classifier. A classifier that has nothing to
 * say abstains by answering null — abstention is a valid answer, not a
 * failure, and it never blocks the write.
 */
export type MemoryClassifierVerdict = {
  readonly level: MemoryWriteLevel;
  /** How sure the classifier is, from 0 to 1. */
  readonly confidence: number;
  readonly reason: string;
};

/** Why the write landed where it landed. It travels with the memory. */
export type MemoryWriteReason =
  | 'project-evidence'
  | 'classifier-personal'
  | 'classifier-anchor'
  | 'promotion-by-reuse'
  | 'personal-anchor'
  | 'safe-default-anchor'
  | 'existing-fact-continuation';

/** An entity a write is bound to, and the kind of evidence that bound it. */
export type MemoryBoundEntity = {
  readonly id: string;
  readonly kind: 'structural' | 'graph';
};

export type MemoryWriteEvidence = {
  /** The scope of the project the session is anchored to. */
  readonly anchorScopeId: string;
  /** The personal scope of the same profile. */
  readonly profileScopeId: string;
  /** Entities the write is structurally bound to (paths of the project). */
  readonly projectBoundEntities: readonly string[];
  /** Entities of the write the project graph reaches. */
  readonly graphBoundEntities: readonly string[];
  /** The verdict of the pluggable classifier; null when it abstained. */
  readonly classifierVerdict: MemoryClassifierVerdict | null;
  /** Distinct anchors where this key was already written for this user. */
  readonly distinctAnchorsOfReuse: number;
};

export type MemoryWriteDecision = {
  readonly scopeId: string;
  readonly level: MemoryWriteLevel;
  readonly reason: MemoryWriteReason;
  readonly confidence: number;
};

/** The confidence a classifier needs before a write may reach the profile. */
export const PERSONAL_PROMOTION_CONFIDENCE = 0.8;

/** The number of distinct anchors a key must reach before reuse promotes it. */
export const REUSE_PROMOTION_ANCHORS = 2;

const clampConfidence = (value: number): number => {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
};

/**
 * Decides the scope of a write from its evidence.
 *
 * The order of the rules is the policy:
 *
 * 1. Project evidence (structural binding or graph reachability) keeps the
 *    write in the anchor.
 * 2. A confident classifier may place it in the profile, or keep it in the
 *    anchor.
 * 3. A key already written in other anchors is promoted: the operator keeps
 *    the same fact wherever they work.
 * 4. Without evidence the write stays in the anchor, the most specific scope
 *    that can hold it.
 */
export const classifyMemoryWrite = (evidence: MemoryWriteEvidence): MemoryWriteDecision => {
  if (evidence.anchorScopeId === evidence.profileScopeId) {
    return {
      scopeId: evidence.profileScopeId,
      level: 'profile',
      reason: 'personal-anchor',
      confidence: 1,
    };
  }

  const projectBound =
    evidence.projectBoundEntities.length > 0 || evidence.graphBoundEntities.length > 0;
  if (projectBound) {
    return {
      scopeId: evidence.anchorScopeId,
      level: 'anchor',
      reason: 'project-evidence',
      confidence: 1,
    };
  }

  const verdict = evidence.classifierVerdict;
  if (verdict) {
    const confidence = clampConfidence(verdict.confidence);
    if (confidence >= PERSONAL_PROMOTION_CONFIDENCE) {
      if (verdict.level === 'profile') {
        return {
          scopeId: evidence.profileScopeId,
          level: 'profile',
          reason: 'classifier-personal',
          confidence,
        };
      }
      return {
        scopeId: evidence.anchorScopeId,
        level: 'anchor',
        reason: 'classifier-anchor',
        confidence,
      };
    }
  }

  if (evidence.distinctAnchorsOfReuse >= REUSE_PROMOTION_ANCHORS) {
    return {
      scopeId: evidence.profileScopeId,
      level: 'profile',
      reason: 'promotion-by-reuse',
      confidence: 0.75,
    };
  }

  return {
    scopeId: evidence.anchorScopeId,
    level: 'anchor',
    reason: 'safe-default-anchor',
    confidence: 0.5,
  };
};
