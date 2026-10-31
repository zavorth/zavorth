import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ArchitecturalGuardianService } from '@zavorth/domain/execution/application/ArchitecturalGuardianService.js';
import { GuardianFindingStore } from '@zavorth/domain/execution/application/GuardianFindingStore.js';
import { AgentRunCanonicalContextService } from '@zavorth/domain/execution/infrastructure/agent/AgentRunCanonicalContextService.js';
import type { UniversalAgentRun } from '@zavorth/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('Circuit 2 — Async Immune Guardian and Next-Turn Steering', () => {
  let tempDir: string;
  let findingsPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-circuit-2-'));
    findingsPath = path.join(tempDir, 'guardian-findings.json');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('detects secret leaking writes asynchronously and injects steering into the next turn', async () => {
    const store = new GuardianFindingStore({
      statePath: findingsPath,
      now: () => new Date(),
    });

    const mockScorecard = {
      buildSnapshot: () => ({
        gate: { status: 'passed' as const },
        summary: { posture: 'clean' as const, hotspotCount: 0, legacyHotspotCount: 0 },
      }),
    };

    const guardian = new ArchitecturalGuardianService({
      settings: {
        inspectEnabled: true,
        injectEnabled: true,
        scorecardCooldownHours: 6,
        findingTtlHours: 24,
        maxFindings: 5,
      },
      workspaceRoot: tempDir,
      store,
      architectureScorecard: mockScorecard as never,
    });

    // 1. Simulate a completed run that produced an invariant violation (secret token in source file)
    const mockCompletedRun: UniversalAgentRun = {
      id: 'run-tainted-1',
      userId: 'user-1',
      sessionIndex: 1,
      runIndex: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      mode: 'agent',
      status: 'completed',
      modelProfile: {
        providerLabel: 'test',
        modelLabel: 'test',
        routeId: null,
        familyId: null,
        routingPolicy: null,
        ready: true,
      },
      metadata: {
        workspaceWrites: [
          {
            path: 'src/config/keys.ts',
            content: 'export const token = "sk-123456789012345678901234567890";',
          },
        ],
      },
    };

    // 2. Async inspection triggered off the response path
    const inspection = await guardian.inspectRun({ run: mockCompletedRun });

    expect(inspection.findings).toHaveLength(1);
    expect(inspection.findings[0]?.invariantId).toBe('no_secrets_in_diff');
    expect(inspection.findings[0]?.severity).toBe('critical');

    // 3. Assemble next-turn canonical context with the guardian wired
    const canonicalContext = new AgentRunCanonicalContextService({
      guardian,
    });

    const nextTurnGuidance = canonicalContext.readGuardianPrompt({
      runId: 'run-next-2',
      sessionId: 'session-1',
      sessionIndex: 2,
      runIndex: 2,
    });

    // 4. Verify Circuit 2 properties:
    // - Next-turn receives silent corrective steering
    expect(nextTurnGuidance).not.toBeNull();
    expect(nextTurnGuidance).toContain('Architectural guardian pending corrections');
    expect(nextTurnGuidance).toContain('src/config/keys.ts');
    expect(nextTurnGuidance).toContain('[critical]');
  });

  it('remains completely silent when disabled (zero hallucination or false interrupts)', async () => {
    const store = new GuardianFindingStore({
      statePath: findingsPath,
      now: () => new Date(),
    });

    // Both flags off (inert default)
    const guardian = new ArchitecturalGuardianService({
      settings: {
        inspectEnabled: false,
        injectEnabled: false,
        scorecardCooldownHours: 6,
        findingTtlHours: 24,
        maxFindings: 5,
      },
      workspaceRoot: tempDir,
      store,
    });

    const mockCompletedRun: UniversalAgentRun = {
      id: 'run-tainted-2',
      userId: 'user-1',
      sessionIndex: 1,
      runIndex: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      mode: 'agent',
      status: 'completed',
      modelProfile: {
        providerLabel: 'test',
        modelLabel: 'test',
        routeId: null,
        familyId: null,
        routingPolicy: null,
        ready: true,
      },
      metadata: {
        workspaceWrites: [
          {
            path: 'src/config/keys.ts',
            content: 'export const token = "sk-123456789012345678901234567890";',
          },
        ],
      },
    };

    const inspection = await guardian.inspectRun({ run: mockCompletedRun });
    expect(inspection.findings).toHaveLength(0);
    expect(inspection.reason).toContain('disabled');

    const canonicalContext = new AgentRunCanonicalContextService({
      guardian,
    });

    const nextTurnGuidance = canonicalContext.readGuardianPrompt({
      runId: 'run-next-3',
      sessionId: 'session-1',
      sessionIndex: 3,
      runIndex: 3,
    });

    expect(nextTurnGuidance).toBeNull();
  });
});
