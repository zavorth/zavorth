import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DecisionCausalityService } from '@zavorth/domain/memory/application/DecisionCausalityService.js';
import { KnowledgeGraphStore } from '@zavorth/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '@zavorth/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import { CausalNoticeStore } from '@zavorth/domain/memory/application/CausalNoticeStore.js';
import { AgentRunCanonicalContextService } from '@zavorth/domain/execution/infrastructure/agent/AgentRunCanonicalContextService.js';

describe('Circuit 3 — Decision Causality and Invalidation Propagation', () => {
  let tempDir: string;
  let memoryDir: string;
  let noticesPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-circuit-3-'));
    memoryDir = path.join(tempDir, '.zavorth', 'memory');
    noticesPath = path.join(tempDir, 'causal-notices.json');
    fs.mkdirSync(memoryDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('records decision premise and notifies next turn when premise is invalidated', () => {
    const graphStore = new KnowledgeGraphStore(memoryDir);
    const traversal = new GraphTraversalEngine(graphStore);
    const noticeStore = new CausalNoticeStore({
      statePath: noticesPath,
      now: () => new Date(),
    });

    const causality = new DecisionCausalityService({
      settings: {
        recordEnabled: true,
        notifyEnabled: true,
        minRiskLevel: 'medium',
        noticeTtlHours: 24,
        maxNotices: 5,
      },
      workspaceRoot: tempDir,
      graphStore,
      traversal,
      noticeStore,
    });

    // 1. Record an architectural decision with premise and touched artifacts
    const recordResult = causality.recordDecision({
      planId: 'plan-auth-jwt',
      premise: 'All clients support HTTP cookies and local storage',
      intent: 'Use cookie-based JWT sessions for client authentication',
      artifacts: ['src/auth/session.ts', 'src/auth/cookie.ts'],
      riskLevel: 'high',
      sessionId: 'session-arch-1',
    });

    expect(recordResult.recorded).toBe(true);
    expect(recordResult.premiseId).toBe('premise:all-clients-support-http-cookies-and-local-storage');

    // 2. Invalidate the premise (e.g. mobile client arrives or user declares no cookie support)
    const invalidationResult = causality.onPremiseInvalidated({
      premiseLabel: 'All clients support HTTP cookies and local storage',
      invalidatedBy: 'mobile-app-cli-contract',
      reason: 'CLI and native mobile clients do not support browser cookies',
    });

    expect(invalidationResult.noticeQueued).toBe(true);
    expect(invalidationResult.impactedDecisions).toContain('Decision for plan plan-auth-jwt');
    expect(invalidationResult.artifacts).toContain('src/auth/session.ts');
    expect(invalidationResult.artifacts).toContain('src/auth/cookie.ts');

    // 3. Assemble next-turn canonical context with causality wired
    const canonicalContext = new AgentRunCanonicalContextService({
      causality,
    });

    const nextTurnGuidance = canonicalContext.readCausalityPrompt({
      runId: 'run-turn-2',
      sessionId: 'session-arch-1',
      sessionIndex: 2,
      runIndex: 2,
    });

    // 4. Verify Circuit 3 properties:
    // - Proactive notice warns about invalidated premises and cites dependent artifacts
    expect(nextTurnGuidance).not.toBeNull();
    expect(nextTurnGuidance).toContain('Causal timeline: invalidated premises with dependent decisions');
    expect(nextTurnGuidance).toContain('All clients support HTTP cookies and local storage');
    expect(nextTurnGuidance).toContain('src/auth/session.ts');
    expect(nextTurnGuidance).toContain('mobile-app-cli-contract');
  });

  it('remains completely silent when notices are disabled or empty (zero false warnings)', () => {
    const graphStore = new KnowledgeGraphStore(memoryDir);
    const traversal = new GraphTraversalEngine(graphStore);
    const noticeStore = new CausalNoticeStore({
      statePath: noticesPath,
      now: () => new Date(),
    });

    // Default configuration: recordEnabled is true, but notifyEnabled is false
    const causality = new DecisionCausalityService({
      settings: {
        recordEnabled: true,
        notifyEnabled: false,
        minRiskLevel: 'medium',
        noticeTtlHours: 24,
        maxNotices: 5,
      },
      workspaceRoot: tempDir,
      graphStore,
      traversal,
      noticeStore,
    });

    causality.recordDecision({
      planId: 'plan-auth-jwt',
      premise: 'Legacy SQL database available',
      intent: 'Use SQL queries directly in facade',
      artifacts: ['src/db/facade.ts'],
      riskLevel: 'medium',
      sessionId: 'session-1',
    });

    const invalidationResult = causality.onPremiseInvalidated({
      premiseLabel: 'Legacy SQL database available',
      invalidatedBy: 'cloud-native-pivot',
      reason: 'Migrated to document store',
    });

    // With notifyEnabled = false, notices are suppressed
    expect(invalidationResult.noticeQueued).toBe(false);

    const canonicalContext = new AgentRunCanonicalContextService({
      causality,
    });

    const nextTurnGuidance = canonicalContext.readCausalityPrompt({
      runId: 'run-turn-2',
      sessionId: 'session-1',
      sessionIndex: 2,
      runIndex: 2,
    });

    expect(nextTurnGuidance).toBeNull();
  });
});
