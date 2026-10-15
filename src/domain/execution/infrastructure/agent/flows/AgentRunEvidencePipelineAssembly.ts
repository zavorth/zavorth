/**
 * Agent run evidence pipeline assembly.
 *
 * Builds the default governed evidence pipeline for the agent run service:
 * every step delegates to the service's evidence collectors (memory with
 * receipts, skill/MCP quarantine, universal-intent trust enforcement,
 * capability negotiation, tool rehearsal, provider arena and mesh
 * consolidation, cross-channel continuity, agent team compiler, ask-before
 * assumption policy, artifact memory, capability autopilot, self-config,
 * receipt replay, the productization gates and capability-loop governance).
 */

import {
  AgentRunEvidencePipeline,
  type AgentRunEvidencePipelineStep,
} from './AgentRunEvidencePipeline.js';
import type { AgentRunService } from '../AgentRunService.js';

export function createDefaultEvidencePipeline(service: AgentRunService): AgentRunEvidencePipeline {
  const steps: AgentRunEvidencePipelineStep[] = [
    {
      id: 'memoryWithReceipts',
      apply: ({ run, generatedAt }) => service.applyMemoryWithReceipts(run, generatedAt),
    },
    {
      id: 'skillMcpQuarantine',
      apply: ({ run, generatedAt }) => service.applySkillMcpQuarantine(run, generatedAt),
    },
    {
      id: 'universalIntentTrustEnforcement',
      apply: ({ run, request, generatedAt }) => service.applyUniversalIntentTrustEnforcement(run, request, generatedAt),
    },
    {
      id: 'capabilityNegotiation',
      apply: ({ run, request, generatedAt }) => service.applyCapabilityNegotiation(run, request || undefined, generatedAt),
    },
    {
      id: 'toolRehearsal',
      apply: ({ run, request, generatedAt }) => service.applyToolRehearsal(run, request || undefined, generatedAt),
    },
    {
      id: 'providerArena',
      apply: ({ run, generatedAt }) => service.applyProviderArena(run, generatedAt),
    },
    {
      id: 'providerMeshConsolidation',
      apply: ({ run, generatedAt }) => service.applyProviderMeshConsolidation(run, generatedAt),
    },
    {
      id: 'crossChannelContinuity',
      apply: ({ run, generatedAt }) => service.applyCrossChannelContinuity(run, generatedAt),
    },
    {
      id: 'agentTeamCompiler',
      apply: ({ run, generatedAt }) => service.applyAgentTeamCompiler(run, generatedAt),
    },
    {
      id: 'askBeforeAssumptionPolicy',
      apply: ({ run, generatedAt }) => service.applyAskBeforeAssumptionPolicy(run, generatedAt),
    },
    {
      id: 'artifactMemory',
      apply: ({ run, generatedAt }) => service.applyArtifactMemory(run, generatedAt),
    },
    {
      id: 'capabilityAutopilot',
      apply: ({ run, generatedAt }) => service.applycapabilityAutopilot(run, generatedAt),
    },
    {
      id: 'selfingZavorthControl',
      apply: ({ run, generatedAt }) => service.applySelfingZavorthControl(run, generatedAt),
    },
    {
      id: 'runArtifactReceiptReplay',
      apply: ({ run, generatedAt }) => service.applyRunArtifactReceiptReplay(run, generatedAt),
    },
    {
      id: 'productizationEvidence',
      apply: ({ run, generatedAt }) => service.applyProductizationEvidence(run, generatedAt),
    },
    {
      id: 'productEntryRuntime',
      apply: ({ run, generatedAt }) => service.applyProductEntryRuntime(run, generatedAt),
    },
    {
      id: 'releaseInstallerRollbackPath',
      apply: ({ run, generatedAt }) => service.applyReleaseInstallerRollbackPath(run, generatedAt),
    },
    {
      id: 'publicSiteDocsDemoSync',
      apply: ({ run, generatedAt }) => service.applyPublicSiteDocsDemoSync(run, generatedAt),
    },
    {
      id: 'feedbackTelemetryProductLoop',
      apply: ({ run, generatedAt }) => service.applyFeedbackTelemetryProductLoop(run, generatedAt),
    },
    {
      id: 'publicAdoptionPilotLoop',
      apply: ({ run, generatedAt }) => service.applyPublicAdoptionPilotLoop(run, generatedAt),
    },
    {
      id: 'integrationShowcasePartnerSurface',
      apply: ({ run, generatedAt }) => service.applyIntegrationShowcasePartnerSurface(run, generatedAt),
    },
    {
      id: 'releaseAdoptionReadiness',
      apply: ({ run, generatedAt }) => service.applyReleaseAdoptionReadiness(run, generatedAt),
    },
    {
      id: 'releaseCandidatePreCanaryGate',
      apply: ({ run, generatedAt }) => service.applyReleaseCandidatePreCanaryGate(run, generatedAt),
    },
    {
      id: 'blueprintCompletionGate',
      apply: ({ run, generatedAt }) => service.applyBlueprintCompletionGate(run, generatedAt),
    },
    {
      id: 'capabilityLoopGovernance',
      apply: ({ run, request }) => {
        if (request) {
          service.applyCapabilityLoopGovernance(run, request);
        }
      },
    },
  ];
  return new AgentRunEvidencePipeline({
    steps,
    workerMode: service.evidenceWorkerMode,
    worker: service.evidenceWorker,
    asyncCollectorIds: service.asyncEvidenceCollectorIds || undefined,
  });
}
