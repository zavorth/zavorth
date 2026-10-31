import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentRunIntelligenceFabricCanary } from '@zavorth/domain/execution/infrastructure/agent/flows/AgentRunIntelligenceFabricCanary.js';
import { ZavorthIntelligenceFabricService } from '@zavorth/domain/workspace/application/ZavorthIntelligencePipelineService.js';
import { ZavorthIntelligenceFabricLearningService } from '@zavorth/domain/ecosystem/application/ZavorthIntelligenceFabricLearningService.js';
import { IntelligenceRoutingPolicyService } from '@zavorth/domain/workspace/application/IntelligenceRoutingPolicyService.js';
import type { UniversalAgentRequest, UniversalAgentRun } from '@zavorth/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('Circuit 1 — Telemetry Loop and Scoreboard Integration', () => {
  let tempDir: string;
  let ledgerPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-circuit-1-'));
    ledgerPath = path.join(tempDir, 'learning-ledger.jsonl');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createSampleRecord(modelId: string, success: boolean, latencyMs: number) {
    return JSON.stringify({
      schemaVersion: 1,
      runId: `run-${Date.now()}-${Math.random()}`,
      recordedAt: new Date().toISOString(),
      source: 'canary',
      taskEval: {
        taskId: 'task-1',
        taskKind: 'research',
        complexity: 'easy',
        riskLevel: 1,
        modelUsed: modelId,
        success,
        userCorrectionNeeded: false,
        testsPassed: true,
        securityIssuesFound: false,
        latencyMs,
        costEstimate: null,
        lessons: [],
      },
      routing: {
        modelId,
        providerId: 'provider-mesh',
        routeId: `route:${modelId}`,
        ready: true,
      },
      safety: {
        rawSecretsSerialized: false,
        liveActionApplied: false,
        riskGate: 'allow',
        verifierStatus: 'passed',
        capabilityBuilderStatus: 'not_needed',
      },
      lessons: [],
    });
  }

  it('connects historical performance ledger to canary model selection and fallback order for safe tasks', () => {
    // 1. Seed telemetry ledger with historical evidence:
    // model-champion: 25 runs, 100% success, 400ms latency
    // model-struggling: 25 runs, 40% success, 1200ms latency
    const records: string[] = [];
    for (let i = 0; i < 25; i++) {
      records.push(createSampleRecord('model-champion', true, 400));
      records.push(createSampleRecord('model-struggling', i < 10, 1200));
    }
    fs.writeFileSync(ledgerPath, records.map((r) => `${r}\n`).join(''), 'utf8');

    const learningService = new ZavorthIntelligenceFabricLearningService({
      now: () => new Date(),
      ledgerPath,
    });

    const routingPolicy = new IntelligenceRoutingPolicyService({
      settings: {
        tieBreakEnabled: true,
        fallbackOrderEnabled: true,
        autoSelectEnabled: true,
        minSamples: 20,
        recencyDays: 30,
        securityIssueRateLimit: 0.2,
      },
      performance: ({ taskKind }) =>
        learningService.buildModelPerformanceLedger().filter((e) => e.taskKind === taskKind),
    });

    const fabricService = new ZavorthIntelligenceFabricService({
      now: () => new Date(),
      routingPolicy,
      aiFirstRoutePlan: {
        normalize: () => ({
          normalized: {
            intent: { primary: 'research' },
          },
        }),
      } as never,
      modelPicker: {
        buildPicker: () => ({
          schemaVersion: 1,
          generatedAt: new Date().toISOString(),
          contract: null,
          selected: {
            familyId: 'research',
            routeId: 'route:model-struggling',
            modelId: 'model-struggling',
            providerId: 'provider-mesh',
            ready: true,
            explanation: ['default initial pick'],
          },
          families: [
            {
              familyId: 'research',
              primaryRouteId: 'route:model-struggling',
              vendorId: 'provider-mesh',
              defaultModelName: 'model-struggling',
              ready: true,
            },
            {
              familyId: 'research',
              primaryRouteId: 'route:model-champion',
              vendorId: 'provider-mesh',
              defaultModelName: 'model-champion',
              ready: true,
            },
          ],
          explanation: ['picker candidates'],
        } as never),
      },
    });

    const canary = new AgentRunIntelligenceFabricCanary({
      now: () => new Date(),
      fabric: fabricService,
      learning: learningService,
      defaultMode: 'canary',
    });

    const mockRun: UniversalAgentRun = {
      id: 'test-run-1',
      userId: 'user-1',
      sessionIndex: 1,
      runIndex: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      mode: 'agent',
      status: 'pending',
      modelProfile: {
        providerLabel: 'provider not configured',
        modelLabel: 'model not configured',
        routeId: null,
        familyId: null,
        routingPolicy: null,
        ready: false,
        fallbackOrder: [],
        selectionExplanation: [],
      },
      metadata: {},
    };

    const mockRequest: UniversalAgentRequest = {
      id: 'req-1',
      runId: 'test-run-1',
      userId: 'user-1',
      channel: 'test-surface',
      text: 'please analyze and summarize project documentation and architectural patterns',
      metadata: {
        universalIntent: 'research',
      },
      timestamp: new Date(),
    };

    const metadata = canary.apply({
      run: mockRun,
      request: mockRequest,
      canOrientModel: true,
    });

    // Verify Circuit 1:
    // 1. Snapshot picked champion based on scoreboard evidence despite struggling being first
    expect(metadata.fabric.model.selectedModelId).toBe('model-champion');

    // 2. Run modelProfile received the telemetry-selected model
    expect(mockRun.modelProfile.modelLabel).toBe('model-champion');
    expect(mockRun.modelProfile.routeId).toBe('route:model-champion');

    // 3. Fallback order reflects evidenced ranking
    expect(mockRun.modelProfile.fallbackOrder).toContain('model-champion');
    expect(mockRun.modelProfile.fallbackOrder).toContain('model-struggling');

    // 4. Selection explanation transparently includes the scoreboard rationale
    expect(mockRun.modelProfile.selectionExplanation?.some((e) => e.toLowerCase().includes('scoreboard'))).toBe(true);
  });

  it('preserves current runtime model on Risk 3 requests and provides draft guidance only', () => {
    const records: string[] = [];
    for (let i = 0; i < 25; i++) {
      records.push(createSampleRecord('model-champion', true, 400));
    }
    fs.writeFileSync(ledgerPath, records.map((r) => `${r}\n`).join(''), 'utf8');

    const learningService = new ZavorthIntelligenceFabricLearningService({
      now: () => new Date(),
      ledgerPath,
    });

    const routingPolicy = new IntelligenceRoutingPolicyService({
      settings: {
        tieBreakEnabled: true,
        fallbackOrderEnabled: true,
        autoSelectEnabled: true,
        minSamples: 20,
        recencyDays: 30,
        securityIssueRateLimit: 0.2,
      },
      performance: ({ taskKind }) =>
        learningService.buildModelPerformanceLedger().filter((e) => e.taskKind === taskKind),
    });

    const fabricService = new ZavorthIntelligenceFabricService({
      now: () => new Date(),
      routingPolicy,
      aiFirstRoutePlan: {
        normalize: () => ({
          normalized: {
            intent: { primary: 'coding' },
          },
        }),
      } as never,
      modelPicker: {
        buildPicker: () => ({
          schemaVersion: 1,
          generatedAt: new Date().toISOString(),
          contract: null,
          selected: {
            familyId: 'coding',
            routeId: 'route:model-champion',
            modelId: 'model-champion',
            providerId: 'provider-mesh',
            ready: true,
            explanation: ['champion pick'],
          },
          families: [],
          explanation: [],
        } as never),
      },
    });

    const canary = new AgentRunIntelligenceFabricCanary({
      now: () => new Date(),
      fabric: fabricService,
      learning: learningService,
      defaultMode: 'canary',
    });

    const mockRun: UniversalAgentRun = {
      id: 'test-run-risk3',
      userId: 'user-1',
      sessionIndex: 1,
      runIndex: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      mode: 'agent',
      status: 'pending',
      modelProfile: {
        providerLabel: 'provider not configured',
        modelLabel: 'model not configured',
        routeId: null,
        familyId: null,
        routingPolicy: null,
        ready: false,
        fallbackOrder: [],
        selectionExplanation: [],
      },
      metadata: {},
    };

    const mockRequest: UniversalAgentRequest = {
      id: 'req-risk3',
      runId: 'test-run-risk3',
      userId: 'user-1',
      channel: 'test-surface',
      text: 'please write typescript code to implement this feature and modify workspace files',
      metadata: {
        universalIntent: 'coding',
      },
      timestamp: new Date(),
    };

    const metadata = canary.apply({
      run: mockRun,
      request: mockRequest,
      canOrientModel: true,
    });

    expect(metadata.orientation.scope).toBe('risk-3-draft-guidance');
    expect(metadata.orientation.modelSelectionApplied).toBe(false);
    expect(mockRun.modelProfile.modelLabel).toBe('model not configured');
    expect(mockRun.metadata.intelligenceFabricDraftGuidance).toBeDefined();
  });
});
