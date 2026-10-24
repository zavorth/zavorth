import type {
  HarnessCase,
  HarnessComponentRef,
  HarnessLesson,
  HarnessProposal,
  HarnessProbeOutcome,
} from './types.js';

export type IHarnessProposalPort = {
  propose(input: {
    readonly component: HarnessComponentRef;
    readonly componentText: string;
    readonly harnessCase: HarnessCase;
  }): Promise<HarnessProposal>;
};

export type IHarnessProbePort = {
  probe(input: {
    readonly component: HarnessComponentRef;
    readonly componentText: string;
    readonly harnessCase: HarnessCase;
  }): Promise<HarnessProbeOutcome>;
};

export type IHarnessLessonStorePort = {
  listLessons(): Promise<readonly HarnessLesson[]>;
  appendLesson(lesson: HarnessLesson): Promise<void>;
};

export type IHarnessApprovalPort = {
  requestBudgetApproval(input: {
    readonly component: HarnessComponentRef;
    readonly caseSummary: string;
    readonly reason: string;
  }): Promise<'approved' | 'denied'>;
};
