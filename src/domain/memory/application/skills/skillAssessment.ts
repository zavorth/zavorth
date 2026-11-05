/**
 * How a candidate is judged to be a skill.
 *
 * A skill is a routine that runs the same way in another project. The
 * judgment is made of evidence, never of a constant: the lexicon of the
 * repository says which words name a routine, a procedure or a preference,
 * and the policy says how much each evidence is worth.
 *
 * The judgment stores nothing. It is an opinion about a candidate, and an
 * opinion is worth exactly as much as the evidence behind it.
 */
import {
  PREFERENCE_SIGNAL_TERMS,
  PROCEDURE_SIGNAL_TERMS,
  buildTermPattern,
} from '../../../../i18n/catalogs/adaptive/index.js';
import { hasRoutineSignal } from './routineSignals.js';

/** Compiled from the locale lexicon — the signals never live inline in code. */
const PROCEDURE_SIGNAL_PATTERN = buildTermPattern(PROCEDURE_SIGNAL_TERMS);
const PREFERENCE_SIGNAL_PATTERN = buildTermPattern(PREFERENCE_SIGNAL_TERMS);

/** The evidence a candidate carries. Every field is observable in the text. */
export type SkillCandidateEvidence = {
  /** The text names a repeatable engineering routine. */
  routine: boolean;
  /** The text names an explicit procedure (workflow, checklist, steps). */
  procedure: boolean;
  /** The text states a personal preference. */
  preference: boolean;
};

/**
 * The weights of the judgment.
 *
 * Data, so a change of policy is a diff and not a rewrite of the code.
 */
export const SKILL_ASSESSMENT_POLICY = {
  base: {
    /** Without evidence, a candidate is not general enough to be a skill. */
    generality: 0.4,
    /** Without evidence, a candidate is not deterministic enough to be a skill. */
    determinism: 0.35,
  },
  weights: {
    /** A named routine transfers to another project. */
    routine: 0.5,
    /** An explicit procedure transfers to another project. */
    procedure: 0.25,
    /** A personal preference does not transfer: it belongs to one person. */
    preference: -0.35,
  },
  thresholds: {
    /** Below this generality, the candidate stays a procedure. */
    minGenerality: 0.55,
    /** Below this determinism, the candidate stays a procedure. */
    minDeterminism: 0.55,
  },
} as const;

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** Reads the evidence of a candidate out of its text. */
export function readSkillCandidateEvidence(text: string): SkillCandidateEvidence {
  const normalized = String(text || '').trim();
  return {
    routine: hasRoutineSignal(normalized),
    procedure: PROCEDURE_SIGNAL_PATTERN.test(normalized),
    preference: PREFERENCE_SIGNAL_PATTERN.test(normalized),
  };
}

/**
 * The scores of a candidate.
 *
 * Generality asks whether the candidate transfers to another project, so a
 * personal preference counts against it. Determinism asks whether the same
 * steps would run again, so only a routine or an explicit procedure counts
 * for it.
 */
export function scoreSkillCandidate(
  evidence: SkillCandidateEvidence,
): { generality: number; determinism: number } {
  const { base, weights } = SKILL_ASSESSMENT_POLICY;
  const transfer = (evidence.routine ? weights.routine : 0)
    + (evidence.procedure ? weights.procedure : 0);
  const generality = clamp(
    base.generality + transfer + (evidence.preference ? weights.preference : 0),
  );
  const determinism = clamp(base.determinism + transfer);
  return {
    generality: Number(generality.toFixed(3)),
    determinism: Number(determinism.toFixed(3)),
  };
}
