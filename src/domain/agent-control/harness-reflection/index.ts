export type {
  HarnessBudgetMode,
  HarnessCase,
  HarnessCaseExpectations,
  HarnessComponentKind,
  HarnessComponentRef,
  HarnessLesson,
  HarnessProbeOutcome,
  HarnessProposal,
  HarnessReflectionReport,
  HarnessVerdict,
} from './types.js';
export type {
  IHarnessApprovalPort,
  IHarnessLessonStorePort,
  IHarnessProbePort,
  IHarnessProposalPort,
} from './HarnessReflectionPorts.js';
export {
  HarnessReflectionService,
  type HarnessReflectInput,
  type HarnessReflectionServiceOptions,
} from './HarnessReflectionService.js';
export { JsonFileHarnessLessonStore } from './infrastructure/JsonFileHarnessLessonStore.js';
export {
  LlmHarnessProposalAdapter,
  LlmHarnessProbeAdapter,
} from './infrastructure/LlmHarnessReflectAdapters.js';
export {
  PermissionHarnessApproval,
  type PermissionHarnessApprovalOptions,
} from './infrastructure/PermissionHarnessApproval.js';
