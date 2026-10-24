import { randomUUID } from 'node:crypto';

import type {
  IHarnessApprovalPort,
  IHarnessLessonStorePort,
  IHarnessProbePort,
  IHarnessProposalPort,
} from './HarnessReflectionPorts.js';
import type {
  HarnessBudgetMode,
  HarnessCase,
  HarnessComponentRef,
  HarnessLesson,
  HarnessProbeOutcome,
  HarnessReflectionReport,
  HarnessVerdict,
} from './types.js';

export interface HarnessReflectionServiceOptions {
  readonly proposalPort: IHarnessProposalPort;
  readonly probePort: IHarnessProbePort;
  readonly lessonStore: IHarnessLessonStorePort;
  readonly approvalPort: IHarnessApprovalPort | null;
}

export interface HarnessReflectInput {
  readonly mode: HarnessBudgetMode;
  readonly component: HarnessComponentRef;
  readonly componentText: string;
  readonly harnessCase: HarnessCase;
  readonly reason?: string;
}

export class HarnessReflectionService {
  private readonly proposalPort: IHarnessProposalPort;
  private readonly probePort: IHarnessProbePort;
  private readonly lessonStore: IHarnessLessonStorePort;
  private readonly approvalPort: IHarnessApprovalPort | null;

  constructor(options: HarnessReflectionServiceOptions) {
    this.proposalPort = options.proposalPort;
    this.probePort = options.probePort;
    this.lessonStore = options.lessonStore;
    this.approvalPort = options.approvalPort;
  }

  public async reflect(input: HarnessReflectInput): Promise<HarnessReflectionReport> {
    const existingLessons = await this.lessonStore.listLessons();
    const relevantLessons = existingLessons.filter((lesson) => isLessonForComponent(lesson, input.component));

    if (input.mode === 'silent') {
      return {
        mode: 'silent',
        component: input.component,
        verdict: 'inconclusive',
        baseline: null,
        candidate: null,
        proposal: null,
        lessonsReviewed: relevantLessons,
        lessonStored: null,
        message: 'Silent mode reviewed existing lessons only; no probes were executed.',
      };
    }

    if (input.mode === 'full' && !this.approvalPort) {
      throw new Error('Full harness reflection requires a budget approval port; none is wired.');
    }
    if (input.mode === 'full') {
      const decision = await this.approvalPort!.requestBudgetApproval({
        component: input.component,
        caseSummary: summarizeCase(input.harnessCase),
        reason: input.reason ?? 'Full harness reflection executes model probes.',
      });
      if (decision !== 'approved') {
        throw new Error(`Harness reflection budget approval was ${decision}.`);
      }
    }

    const proposal = await this.proposalPort.propose({
      component: input.component,
      componentText: input.componentText,
      harnessCase: input.harnessCase,
    });
    const baseline = await this.probePort.probe({
      component: input.component,
      componentText: input.componentText,
      harnessCase: input.harnessCase,
    });
    const candidate = await this.probePort.probe({
      component: input.component,
      componentText: proposal.revisedComponentText,
      harnessCase: input.harnessCase,
    });

    const verdict = composeVerdict(baseline, candidate);
    const lesson = verdict === 'improved'
      ? await this.persistLesson(input, verdict, proposal.rationale)
      : null;

    return {
      mode: input.mode,
      component: input.component,
      verdict,
      baseline,
      candidate,
      proposal,
      lessonsReviewed: relevantLessons,
      lessonStored: lesson,
      message: describeVerdict(verdict),
    };
  }

  private async persistLesson(
    input: HarnessReflectInput,
    verdict: HarnessVerdict,
    rationale: string,
  ): Promise<HarnessLesson> {
    const lesson: HarnessLesson = {
      id: `lesson-${randomUUID().slice(0, 8)}`,
      component: input.component,
      caseSummary: summarizeCase(input.harnessCase),
      verdict,
      proposalRationale: rationale,
      observedAt: new Date().toISOString(),
    };
    await this.lessonStore.appendLesson(lesson);
    return lesson;
  }
}

function isLessonForComponent(lesson: HarnessLesson, component: HarnessComponentRef): boolean {
  return lesson.component.kind === component.kind && lesson.component.id === component.id;
}

function summarizeCase(harnessCase: HarnessCase): string {
  return harnessCase.prompt.slice(0, 160);
}

function composeVerdict(baseline: HarnessProbeOutcome, candidate: HarnessProbeOutcome): HarnessVerdict {
  if (candidate.passed && !baseline.passed) {
    return 'improved';
  }
  if (!candidate.passed && baseline.passed) {
    return 'regressed';
  }
  if (candidate.failures.length < baseline.failures.length && candidate.passed === baseline.passed) {
    return 'improved';
  }
  if (candidate.failures.length > baseline.failures.length && candidate.passed === baseline.passed) {
    return 'regressed';
  }
  if (candidate.passed && baseline.passed && candidate.failures.length === baseline.failures.length) {
    return 'unchanged';
  }
  return 'inconclusive';
}

function describeVerdict(verdict: HarnessVerdict): string {
  switch (verdict) {
    case 'improved':
      return 'The proposed harness component improved the case outcome.';
    case 'regressed':
      return 'The proposed harness component regressed the case outcome.';
    case 'unchanged':
      return 'The proposed harness component produced an unchanged outcome.';
    default:
      return 'The harness reflection outcome was inconclusive.';
  }
}
