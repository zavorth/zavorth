import type { UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';
import { type AgentRunFlowHost, recordOrNull } from './AgentRunSpecializedFlowUtils.js';

export interface IAgentRunEvidenceFlows {
  applyProviderArena(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyProviderMeshConsolidation(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyArtifactMemory(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applycapabilityAutopilot(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyAgentTeamCompiler(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyAskBeforeAssumptionPolicy(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyCrossChannelContinuity(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applySelfingZavorthControl(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyRunArtifactReceiptReplay(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyProductizationEvidence(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyProductEntryRuntime(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyReleaseInstallerRollbackPath(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyPublicSiteDocsDemoSync(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyFeedbackTelemetryProductLoop(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyPublicAdoptionPilotLoop(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyIntegrationShowcasePartnerSurface(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyReleaseAdoptionReadiness(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyReleaseCandidatePreCanaryGate(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
  applyBlueprintCompletionGate(run: UniversalAgentRun, generatedAt?: string): Record<string, unknown> | null;
}

export class AgentRunEvidenceFlows implements IAgentRunEvidenceFlows {
  public constructor(private readonly host: AgentRunFlowHost) {}

  public applyProviderArena(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    const snapshot = this.host.providerArena.buildSnapshot({
      run,
      modelPickerContract: this.host.readModelPickerContractForProviderArena(),
      generatedAt,
    });
    if (!snapshot.summary.hasProviderEvidence && !recordOrNull(run.metadata.providerArena)) {
      return null;
    }
    run.metadata = {
      ...run.metadata,
      providerArena: snapshot,
    };
    return snapshot;
  }

  public applyProviderMeshConsolidation(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'providerMeshConsolidation', () => (
      this.host.providerMeshConsolidation.buildSnapshot({
        run,
        modelPickerContract: this.host.readModelPickerContractForProviderArena(),
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        providerMeshConsolidation: snapshot,
      };
    });
  }

  public applyArtifactMemory(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'artifactMemory', () => (
      this.host.artifactMemory.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        artifactMemory: snapshot,
      };
    });
  }

  public applycapabilityAutopilot(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'capabilityAutopilot', () => (
      this.host.capabilityAutopilot.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        capabilityAutopilot: snapshot,
      };
    });
  }

  public applyAgentTeamCompiler(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'agentTeamCompiler', () => (
      this.host.agentTeamCompiler.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        agentTeamCompiler: snapshot,
      };
    });
  }

  public applyAskBeforeAssumptionPolicy(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'askBeforeAssumptionPolicy', () => (
      this.host.askBeforeAssumptionPolicy.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        askBeforeAssumptionPolicy: snapshot,
      };
    });
  }

  public applyCrossChannelContinuity(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'crossChannelContinuity', () => (
      this.host.crossChannelContinuity.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        crossChannelContinuity: snapshot,
      };
    });
  }

  public applySelfingZavorthControl(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'agentSelfConfig', () => (
      this.host.selfingZavorthControl.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        agentSelfConfig: snapshot,
      };
    });
  }

  public applyRunArtifactReceiptReplay(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'runArtifactReceiptReplay', () => (
      this.host.runArtifactReceiptReplay.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        runArtifactReceiptReplay: snapshot,
      };
    });
  }

  public applyProductizationEvidence(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'productizationEvidence', () => (
      this.host.productizationEvidence.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        productizationEvidence: snapshot,
      };
    });
  }

  public applyProductEntryRuntime(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'productEntryRuntime', () => (
      this.host.productEntryRuntime.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        productEntryRuntime: snapshot,
      };
    });
  }

  public applyReleaseInstallerRollbackPath(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'releaseInstallerRollbackPath', () => (
      this.host.releaseInstallerRollbackPath.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        releaseInstallerRollbackPath: snapshot,
      };
    });
  }

  public applyPublicSiteDocsDemoSync(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'publicSiteDocsDemoSync', () => (
      this.host.publicSiteDocsDemoSync.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        publicSiteDocsDemoSync: snapshot,
      };
    });
  }

  public applyFeedbackTelemetryProductLoop(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'feedbackTelemetryProductLoop', () => (
      this.host.feedbackTelemetryProductLoop.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        feedbackTelemetryProductLoop: snapshot,
      };
    });
  }

  public applyPublicAdoptionPilotLoop(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'publicAdoptionPilotLoop', () => (
      this.host.publicAdoptionPilotLoop.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        publicAdoptionPilotLoop: snapshot,
      };
    });
  }

  public applyIntegrationShowcasePartnerSurface(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'integrationShowcasePartnerSurface', () => (
      this.host.integrationShowcasePartnerSurface.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        integrationShowcasePartnerSurface: snapshot,
      };
    });
  }

  public applyReleaseAdoptionReadiness(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'releaseAdoptionReadiness', () => (
      this.host.releaseAdoptionReadiness.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        releaseAdoptionReadiness: snapshot,
      };
    });
  }

  public applyReleaseCandidatePreCanaryGate(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'releaseCandidatePreCanaryGate', () => (
      this.host.releaseCandidatePreCanaryGate.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        releaseCandidatePreCanaryGate: snapshot,
      };
    });
  }

  public applyBlueprintCompletionGate(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.host.now().toISOString(),
  ): Record<string, unknown> | null {
    return this.host.applyCachedEvidenceSnapshot(run, 'blueprintCompletionGate', () => (
      this.host.blueprintCompletionGate.buildSnapshot({
        run,
        generatedAt,
      })
    ), (snapshot: Record<string, unknown>) => {
      run.metadata = {
        ...run.metadata,
        blueprintCompletionGate: snapshot,
      };
    });
  }
}
