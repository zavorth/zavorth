export type HarnessBudgetMode = 'silent' | 'light' | 'full';

export type HarnessComponentKind = 'system_prompt' | 'skill';

export type HarnessComponentRef = {
  readonly kind: HarnessComponentKind;
  readonly id: string;
};

export type HarnessCaseExpectations = {
  readonly mustInclude: readonly string[];
  readonly mustNotInclude: readonly string[];
};

export type HarnessCase = {
  readonly prompt: string;
  readonly expectations: HarnessCaseExpectations;
};

export type HarnessProposal = {
  readonly revisedComponentText: string;
  readonly rationale: string;
};

export type HarnessProbeOutcome = {
  readonly passed: boolean;
  readonly responseText: string;
  readonly failures: readonly string[];
};

export type HarnessVerdict = 'improved' | 'regressed' | 'unchanged' | 'inconclusive';

export type HarnessLesson = {
  readonly id: string;
  readonly component: HarnessComponentRef;
  readonly caseSummary: string;
  readonly verdict: HarnessVerdict;
  readonly proposalRationale: string;
  readonly observedAt: string;
};

export type HarnessReflectionReport = {
  readonly mode: HarnessBudgetMode;
  readonly component: HarnessComponentRef;
  readonly verdict: HarnessVerdict;
  readonly baseline: HarnessProbeOutcome | null;
  readonly candidate: HarnessProbeOutcome | null;
  readonly proposal: HarnessProposal | null;
  readonly lessonsReviewed: readonly HarnessLesson[];
  readonly lessonStored: HarnessLesson | null;
  readonly message: string;
};
