import type { SddOrchestratorService } from '../../../application/SddOrchestratorService.js';

export type MultiAgentWorkflowPlannerServiceDeps = {
  sddOrchestrator?: Pick<SddOrchestratorService, 'inspect' | 'isKnownFeature'>;
};
